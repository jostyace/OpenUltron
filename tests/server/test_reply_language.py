"""The phone's Spanish system prompt must keep the linked PC answering in Spanish."""

from __future__ import annotations

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")


def test_reply_lang_note_follows_spanish_system_prompt() -> None:
    from ultron.server import ultron_brain

    es = [
        {
            "role": "system",
            "content": (
                "REGLA OBLIGATORIA: piensa en español y responde ahora y siempre "
                "en español natural y hablado."
            ),
        },
        {"role": "user", "content": "¿Qué hora es?"},
    ]
    note = ultron_brain._reply_lang_note(es)
    assert "español natural y hablado" in note
    assert "no respondas en inglés" in note

    en = [
        {"role": "system", "content": "Reply in English."},
        {"role": "user", "content": "What time is it?"},
    ]
    assert ultron_brain._reply_lang_note(en) == ""
    assert ultron_brain._reply_lang_note([{"role": "user", "content": "hola"}]) == ""
