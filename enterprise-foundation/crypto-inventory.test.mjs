import test from 'node:test';import assert from 'node:assert/strict';import {assessInventory} from './crypto-inventory.mjs';
test('missing evidence never verified',()=>assert.equal(assessInventory([{component:'tls',algorithm:'ML-KEM-768'}])[0].status,'unverified'));
test('classical public key migration review',()=>assert.equal(assessInventory([{component:'tls',algorithm:'RSA',evidence:'manifest'}])[0].status,'migration-review'));
test('PQC declaration is not certification',()=>assert.equal(assessInventory([{component:'tls',algorithm:'ML-KEM-768',evidence:'manifest'}])[0].status,'pqc-declared-review-required'));
test('unknown algorithms require review',()=>assert.equal(assessInventory([{component:'tls',algorithm:'unknown',evidence:'manifest'}])[0].status,'manual-review'));
