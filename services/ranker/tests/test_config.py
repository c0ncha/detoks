"""Which catalog and clip source `make ranker` uses: the cloud subset when it's set up, else the local sample."""
from pathlib import Path

from detoks.config import choose_catalog, read_env_file

KEYS = {"R2_ACCOUNT_ID": "a", "R2_ACCESS_KEY_ID": "k", "R2_SECRET_ACCESS_KEY": "s", "R2_BUCKET": "b"}


def repo(tmp_path: Path, pulled: bool) -> Path:
    (tmp_path / "data" / "processed").mkdir(parents=True)
    if pulled:
        (tmp_path / "data" / "processed-subset").mkdir(parents=True)
        (tmp_path / "data" / "processed-subset" / "catalog.json").write_text("[]")
    return tmp_path


def test_uses_the_cloud_subset_when_pulled_and_keys_are_set(tmp_path):
    root = repo(tmp_path, pulled=True)
    assert choose_catalog(KEYS, root) == (root / "data" / "processed-subset", "r2")


def test_falls_back_to_the_local_sample_without_keys_or_without_a_pull(tmp_path):
    assert choose_catalog({}, repo(tmp_path, pulled=True)) == (tmp_path / "data" / "processed", "local")
    other = tmp_path / "other"
    assert choose_catalog(KEYS, repo(other, pulled=False)) == (other / "data" / "processed", "local")


def test_an_explicit_data_dir_always_wins(tmp_path):
    root = repo(tmp_path, pulled=True)
    env = {**KEYS, "DETOKS_DATA_DIR": "/fixture"}
    assert choose_catalog(env, root) == (Path("/fixture"), "local")
    assert choose_catalog({**env, "DETOKS_CLIPS": "r2"}, root) == (Path("/fixture"), "r2")


def test_env_file_values_never_override_the_real_environment(tmp_path):
    f = tmp_path / ".env"
    f.write_text("# comment\nR2_BUCKET=from-file\nR2_ACCOUNT_ID = acct \n\nEMPTY=\n")
    env = {"R2_BUCKET": "from-shell"}
    read_env_file(f, env)
    assert env == {"R2_BUCKET": "from-shell", "R2_ACCOUNT_ID": "acct"}
    read_env_file(tmp_path / "missing.env", env)  # no file: no-op
