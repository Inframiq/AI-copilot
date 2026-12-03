"""Choosing the template's own colour is a choice: an explicit null clears the
saved accent, and leaving the field out keeps it (2026-12-04)."""
from app.routers.resumes import _given_accent
from app.schemas.resume import PdfGenerateRequest, ResumeUpdate


def test_an_explicit_null_is_the_templates_colour():
    for model in (PdfGenerateRequest, ResumeUpdate):
        assert _given_accent(model(accent_color=None), "#37c235") is None
        assert _given_accent(model(accent_color="#0b6e3a"), "#37c235") == "#0b6e3a"


def test_left_out_keeps_the_saved_colour():
    for model in (PdfGenerateRequest, ResumeUpdate):
        assert _given_accent(model(font_choice="serif"), "#37c235") == "#37c235"
    assert _given_accent(None, "#37c235") == "#37c235"
