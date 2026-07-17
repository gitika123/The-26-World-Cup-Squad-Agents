"""Duck-typed dependency contracts for the committee engine.

These Protocols mirror CONTRACTS.md §2 (vector store adapter) and §4
(providers) so this package has ZERO imports from the rest of the app.
The engine treats every call defensively: methods may be sync or async
(both are awaited via a small shim in `engine.py`), so any object with
matching method names works — the real backend adapters, or the inline
fakes used by `selftest.py`.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Protocol, runtime_checkable

# A player row is the full payload dict per CONTRACTS.md §1.
Player = Dict[str, Any]


@runtime_checkable
class VectorStoreProtocol(Protocol):
    """CONTRACTS.md §2 — backend/app/services/vectorstore.py adapter."""

    def search_players(
        self,
        nation: str,
        pos_group: Optional[str],
        query_vector_name: str,
        vector: List[float],
        limit: int,
    ) -> List[Player]:
        """Vector search filtered by nation (+ optional pos_group)."""
        ...

    def get_player(self, player_id: str) -> Optional[Player]:
        """Fetch a single full player payload by id."""
        ...

    def find_replacements(self, player_id: str, limit: int = 3) -> List[Player]:
        """Qdrant Recommend API on the 'style' vector (like-for-like)."""
        ...

    def list_players(self, nation: str) -> List[Player]:
        """Full eligible pool for a nation."""
        ...


@runtime_checkable
class LLMProvider(Protocol):
    """CONTRACTS.md §4 — MockLLM returns "" so templates are the default."""

    async def generate(self, persona: str, prompt: str) -> str:
        ...


@runtime_checkable
class GuardrailsProvider(Protocol):
    """CONTRACTS.md §4 — verify_output returns ClaimVerdict dicts:
    {"claim": str, "cite": str, "verified": bool}
    """

    async def check_input(self, text: str) -> Dict[str, Any]:
        ...

    async def verify_output(
        self, text: str, source_rows: List[Player]
    ) -> List[Dict[str, Any]]:
        ...
