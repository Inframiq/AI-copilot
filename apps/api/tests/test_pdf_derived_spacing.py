"""Tests for pdf.py's _derived_spacing — no weasyprint import needed (it's
deferred inside generate_pdf/count_pdf_pages), so these run even in
environments without the native weasyprint/pango libraries installed.
"""
from app.services.pdf import _derived_spacing


def test_derived_spacing_bullet_gap_scales_with_line_spacing():
    tight = _derived_spacing(line_spacing=1.0, paragraph_spacing=12)
    loose = _derived_spacing(line_spacing=1.6, paragraph_spacing=12)
    assert loose["bullet_gap"] > tight["bullet_gap"]
    # Stays within the 3-6px band real resume-formatting guidance
    # recommends for bullet-to-bullet spacing, across the slider's full range.
    assert 3 <= tight["bullet_gap"] <= 6
    assert 3 <= loose["bullet_gap"] <= 6


def test_derived_spacing_section_gap_scales_with_paragraph_spacing():
    tight = _derived_spacing(line_spacing=1.25, paragraph_spacing=0)
    loose = _derived_spacing(line_spacing=1.25, paragraph_spacing=24)
    assert loose["section_gap"] > tight["section_gap"]
    # 1.5x paragraph_spacing, per "1.5-2x between sections" guidance.
    assert loose["section_gap"] == round(24 * 1.5)
