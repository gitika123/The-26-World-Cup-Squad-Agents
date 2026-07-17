"""The 26 — Committee engine package (COMMITTEE agent workstream).

Pure-Python (stdlib only), self-contained module that runs the AI squad
selection committee: weighted-percentile autopicks, a debate protocol over
the three most contested spots, guardrail-verified citations, and an
injury what-if flow.  It never imports FastAPI or anything outside this
package — the vector store, LLM and guardrails dependencies are injected
as duck-typed objects matching the Protocols in `protocols.py`
(mirroring CONTRACTS.md §2 and §4).
"""

from .engine import CommitteeEngine
from .protocols import GuardrailsProvider, LLMProvider, VectorStoreProtocol

__all__ = [
    "CommitteeEngine",
    "VectorStoreProtocol",
    "LLMProvider",
    "GuardrailsProvider",
]
