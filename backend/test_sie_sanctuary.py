import sie_sanctuary as s

FULL = {"SANCTUARY_MODEL_PATH": "/m.gguf", "SANCTUARY_MODEL_LICENSE": "apache-2.0", "SANCTUARY_ENABLE": "1"}
HAVE = dict(which=lambda b: "/usr/bin/" + b, exists=lambda p: True)
NONE = dict(which=lambda b: None, exists=lambda p: False)


def test_unavailable_by_default_lists_every_missing_prerequisite():
    p = s.probe({}, **NONE)
    assert p["status"] == "unavailable" and set(p["missing"]) == {"model_weights", "model_license_record", "local_runtime", "flag_SANCTUARY_ENABLE"}


def test_real_environment_is_unavailable():
    assert s.probe()["status"] == "unavailable"


def test_generate_never_fakes_success_when_missing():
    r = s.generate("hello", environ={}, **NONE)
    assert r["ok"] is False and r["reason"] == "sanctuary_unavailable"


def test_ready_prerequisites_still_do_not_fake_output():
    assert s.probe(FULL, **HAVE)["status"] == "ready"
    r = s.generate("hello", environ=FULL, **HAVE)
    assert r["ok"] is False and r["reason"] == "execution_not_implemented"


def test_outage_simulation_reports_outage_not_success():
    r = s.generate("hello", environ=FULL, outage=True, **HAVE)
    assert r["ok"] is False and r["reason"] == "local_runtime_outage"


def test_missing_license_alone_blocks():
    env = {k: v for k, v in FULL.items() if k != "SANCTUARY_MODEL_LICENSE"}
    assert s.probe(env, **HAVE)["missing"] == ["model_license_record"]
