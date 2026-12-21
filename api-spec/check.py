# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "openapi-spec-validator==0.9.0",
#   "schemathesis==4.36.3",
#   "pyyaml>=6,<7",
#   "jsonschema>=4.22,<5",
#   "referencing>=0.35,<1",
# ]
# ///
"""Validate the contract and its examples without running a server."""

from pathlib import Path
from urllib.parse import urljoin

import schemathesis
import yaml
from jsonschema import Draft202012Validator
from openapi_spec_validator import validate_url
from referencing import Registry
from referencing.jsonschema import DRAFT202012
from schemathesis.core.result import Err

ROOT = Path(__file__).resolve().parent
SPEC = ROOT / "openapi.yaml"


def check_examples() -> int:
    files = {
        path.as_uri(): yaml.safe_load(path.read_text()) for path in ROOT.rglob("*.yaml")
    }
    registry = Registry().with_resources(
        (uri, DRAFT202012.create_resource(data)) for uri, data in files.items()
    )
    count = 0
    for path in (ROOT / "paths").glob("*.yaml"):
        uri = path.as_uri()
        for item in files[uri].values():
            for method in ("post", "put", "patch"):
                body = item.get(method, {}).get("requestBody", {})
                media = body.get("content", {}).get("application/json", {})
                for example in media.get("examples", {}).values():
                    value = (
                        registry.resolver(uri).lookup(example["$ref"]).contents["value"]
                    )
                    validator = Draft202012Validator(
                        {"$ref": urljoin(uri, media["schema"]["$ref"])},
                        registry=registry,
                        format_checker=Draft202012Validator.FORMAT_CHECKER,
                    )
                    validator.validate(value)
                    count += 1
    return count


if __name__ == "__main__":
    validate_url(SPEC.as_uri())
    schema = schemathesis.openapi.from_path(SPEC)
    operations = list(schema.get_all_operations())
    for operation in operations:
        if isinstance(operation, Err):
            raise operation.err()
    if not operations or len(operations) != schema.statistic.operations.total:
        raise ValueError("Schemathesis skipped operations")
    examples = check_examples()
    print(f"Validated {len(operations)} operations and {examples} request examples.")
