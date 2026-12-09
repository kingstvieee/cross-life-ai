"""Isolated Mongo-compatible test double for Residence. Never contacts hardware or Mongo.

Models atomic _id uniqueness, conditional updates, nested $set, and $max used
by the Residence contracts. Does not substitute for real Mongo integration tests.
"""
from copy import deepcopy
from types import SimpleNamespace


class DuplicateKey(Exception):
    code = 11000


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, limit):
        return self.docs[:limit]


def read_path(doc, path):
    for part in path.split('.'):
        if not isinstance(doc, dict):
            return None
        doc = doc.get(part)
    return doc


def write_path(doc, path, value):
    parts = path.split('.')
    for part in parts[:-1]:
        doc = doc.setdefault(part, {})
    doc[parts[-1]] = deepcopy(value)


class Collection:
    def __init__(self):
        self.docs = []

    def _match(self, d, query):
        for key, wanted in query.items():
            actual = read_path(d, key)
            if isinstance(wanted, dict) and '$gt' in wanted:
                if actual is None or not actual > wanted['$gt']:
                    return False
            elif actual != wanted:
                return False
        return True

    def _view(self, d, projection):
        if projection and any(v == 1 for v in projection.values()):
            return {k: deepcopy(v) for k, v in d.items() if projection.get(k) == 1}
        return {k: deepcopy(v) for k, v in d.items() if not (projection and projection.get(k) == 0)}

    def find(self, query, projection=None):
        return Cursor([self._view(d, projection) for d in self.docs if self._match(d, query)])

    async def find_one(self, query, projection=None):
        return next((self._view(d, projection) for d in self.docs if self._match(d, query)), None)

    async def insert_one(self, doc):
        if '_id' in doc and any(d.get('_id') == doc['_id'] for d in self.docs):
            raise DuplicateKey()
        self.docs.append(deepcopy(doc))

    async def delete_one(self, query):
        for i, d in enumerate(self.docs):
            if self._match(d, query):
                self.docs.pop(i)
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)

    def _update(self, doc, update):
        for k, v in update.get('$set', {}).items():
            write_path(doc, k, v)
        for k, v in update.get('$max', {}).items():
            current = read_path(doc, k)
            if current is None or v > current:
                write_path(doc, k, v)

    async def update_one(self, query, update, upsert=False):
        for d in self.docs:
            if self._match(d, query):
                before = deepcopy(d)
                self._update(d, update)
                return SimpleNamespace(matched_count=1, modified_count=int(d != before))
        if upsert:
            doc = deepcopy(query)
            self._update(doc, update)
            await self.insert_one(doc)
        return SimpleNamespace(matched_count=0, modified_count=0)

    async def update_many(self, query, update):
        for d in self.docs:
            if self._match(d, query):
                self._update(d, update)
