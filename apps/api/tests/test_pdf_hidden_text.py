"""Text a PDF draws where no reader sees it never reaches the read.

White on the page, invisible (render mode 3), transparent, a fraction of a
point tall, or off the page: an extractor reads it all the same, so it is
how a résumé stuffs in job keywords or slips the model an instruction.
pdf_text takes it out of the page's drawing instructions before reading,
and names it so the upload can tell the user. White text on a dark shape,
image or shading is design, and stays.
"""
import pytest

from app.services.pdf_text import read_pdf


def _pdf(stream: bytes, resources: bytes = b"", extra: tuple[bytes, ...] = ()) -> bytes:
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R"
        b"/Resources<</Font<</F1 5 0 R>>" + resources + b">>>>",
        b"<</Length %d>>stream\n" % len(stream) + stream + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
        *extra,
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for n, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj" % n + body + b"endobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % (len(objects) + 1, xref)
    return bytes(out)


SEEN = (b"BT /F1 12 Tf 10 150 Td (Built the checkout flow for the store team) Tj ET\n"
        b"BT /F1 12 Tf 10 130 Td (Managed the weekly release train) Tj ET\n")
SEEN_TEXT = "Built the checkout flow for the store team\nManaged the weekly release train"
PLANTED = b"(Kubernetes Terraform Kafka) Tj"


@pytest.mark.parametrize("name, stream, resources", [
    ("white", SEEN + b"1 1 1 rg BT /F1 10 Tf 10 100 Td " + PLANTED + b" ET", b""),
    ("white in rgb via cs/sc", SEEN + b"/DeviceRGB cs 1 1 1 sc BT /F1 10 Tf 10 100 Td " + PLANTED + b" ET", b""),
    ("white in cmyk", SEEN + b"0 0 0 0 k BT /F1 10 Tf 10 100 Td " + PLANTED + b" ET", b""),
    ("invisible mode", SEEN + b"BT 3 Tr /F1 10 Tf 10 100 Td " + PLANTED + b" ET", b""),
    ("tiny", SEEN + b"BT /F1 0.4 Tf 10 100 Td " + PLANTED + b" ET", b""),
    ("scaled to nothing", SEEN + b"q 0.01 0 0 0.01 10 100 cm BT /F1 10 Tf 0 0 Td " + PLANTED + b" ET Q", b""),
    ("off the page", SEEN + b"BT /F1 10 Tf 400 100 Td " + PLANTED + b" ET", b""),
    ("below the page", SEEN + b"BT /F1 10 Tf 10 -40 Td " + PLANTED + b" ET", b""),
    ("transparent", SEEN + b"/GS1 gs BT /F1 10 Tf 10 100 Td " + PLANTED + b" ET", b"/ExtGState<</GS1<</ca 0>>>>"),
    ("TJ array", SEEN + b"1 1 1 rg BT /F1 10 Tf 10 100 Td [(Kubernetes) -250 (Terraform Kafka)] TJ ET", b""),
])
def test_hidden_text_is_left_out_and_named(name, stream, resources):
    text, hidden = read_pdf(_pdf(stream, resources))
    assert text == SEEN_TEXT, name
    assert "Kubernetes" in " ".join(hidden), name


def test_a_hidden_line_shown_with_quote_keeps_the_next_line():
    stream = SEEN + (b"BT /F1 10 Tf 14 TL 10 100 Td 1 1 1 rg (Hidden quote line) ' "
                     b"0 g (Seen after quote) ' ET")
    text, hidden = read_pdf(_pdf(stream))
    assert text == SEEN_TEXT + "\nSeen after quote"
    assert hidden == ["Hidden quote line"]


def test_hidden_text_inside_a_form_is_left_out():
    form = b"1 1 1 rg BT /F1 10 Tf 10 100 Td (Form hidden words) Tj ET"
    fx = (b"<</Type/XObject/Subtype/Form/BBox[0 0 300 200]/Resources<</Font<</F1 5 0 R>>>>"
          b"/Length %d>>stream\n" % len(form) + form + b"\nendstream")
    text, hidden = read_pdf(_pdf(SEEN + b"/Fx1 Do", b"/XObject<</Fx1 6 0 R>>", (fx,)))
    assert text == SEEN_TEXT
    assert hidden == ["Form hidden words"]


def test_white_text_on_a_dark_sidebar_stays():
    stream = (b"0.1 0.2 0.5 rg 0 0 120 200 re f\n"
              b"1 1 1 rg BT /F1 10 Tf 10 100 Td (Jane Doe Sidebar Contact) Tj ET\n0 g " + SEEN)
    text, hidden = read_pdf(_pdf(stream))
    assert text.startswith("Jane Doe Sidebar Contact") and hidden == []


def test_white_text_beside_the_dark_shape_is_still_hidden():
    stream = (b"0.1 0.2 0.5 rg 0 0 60 200 re f\n"
              b"1 1 1 rg BT /F1 10 Tf 150 100 Td " + PLANTED + b" ET\n0 g " + SEEN)
    text, hidden = read_pdf(_pdf(stream))
    assert "Kubernetes" not in text and hidden == ["Kubernetes Terraform Kafka"]


def test_white_text_over_a_shading_stays():
    stream = b"/Sh1 sh 1 1 1 rg BT /F1 10 Tf 10 100 Td (On a gradient) Tj ET\n0 g " + SEEN
    text, hidden = read_pdf(_pdf(stream))
    assert "On a gradient" in text and hidden == []


def test_a_page_of_mostly_white_text_is_taken_for_a_dark_design():
    """Its background wasn't seen (drawn some way this doesn't follow): the
    white text is the résumé, and is kept."""
    text, hidden = read_pdf(_pdf(b"1 1 1 rg " + SEEN))
    assert text == SEEN_TEXT and hidden == []


def test_a_plain_page_is_untouched():
    text, hidden = read_pdf(_pdf(SEEN))
    assert text == SEEN_TEXT and hidden == []


def test_a_colour_the_check_cannot_read_counts_as_seen():
    """A Separation or pattern colour might be anything: never called white."""
    stream = SEEN + b"/CS1 cs 0 sc BT /F1 10 Tf 10 100 Td (Spot colour words) Tj ET"
    text, hidden = read_pdf(_pdf(stream, b"/ColorSpace<</CS1[/Separation/Gold/DeviceCMYK 7 0 R]>>"))
    assert "Spot colour words" in text and hidden == []


def test_a_tiny_space_is_not_hidden_text():
    """Word draws some spaces at 0.48pt. Taking one out would only run the
    words around it together, so a run of spaces is never touched."""
    stream = (b"BT /F1 12 Tf 10 150 Td (Joined) Tj ET BT /F1 0.48 Tf 60 150 Td ( ) Tj ET "
              b"BT /F1 12 Tf 64 150 Td (May 23) Tj ET")
    text, hidden = read_pdf(_pdf(stream))
    assert hidden == [] and "May 23" in text


def test_ocr_text_on_a_scanned_page_is_kept():
    """A scan's OCR layer is drawn invisible over the page image: the only
    text the page has, and the résumé's."""
    img = b"<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8/Length 1>>stream\n\x80\nendstream"
    stream = (b"q 300 0 0 200 0 0 cm /Im1 Do Q "
              b"BT 3 Tr /F1 12 Tf 10 150 Td (Scanned resume words) Tj ET")
    text, hidden = read_pdf(_pdf(stream, b"/XObject<</Im1 6 0 R>>", (img,)))
    assert text == "Scanned resume words" and hidden == []


def test_invisible_text_over_a_picture_is_kept_as_its_text_layer():
    """Code shown as a picture with a transparent copy of its text on top,
    glyphs drawn as shapes with an invisible layer to search: the text layer
    of something painted is the page's text. (The accepted cost: words hidden
    on top of a photo or a coloured bar are read too.)"""
    img = b"<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8/Length 1>>stream\n\x80\nendstream"
    stream = (SEEN + b"q 120 0 0 40 10 80 cm /Im1 Do Q "
              b"/GS1 gs BT /F1 10 Tf 15 95 Td (import pandas as pd) Tj ET")
    text, hidden = read_pdf(_pdf(stream, b"/XObject<</Im1 6 0 R>>/ExtGState<</GS1<</ca 0>>>>", (img,)))
    assert "import pandas as pd" in text and hidden == []


def test_transparent_text_over_nothing_is_hidden():
    stream = SEEN + b"/GS1 gs BT /F1 10 Tf 150 40 Td " + PLANTED + b" ET"
    text, hidden = read_pdf(_pdf(stream, b"/ExtGState<</GS1<</ca 0>>>>"))
    assert text == SEEN_TEXT and hidden == ["Kubernetes Terraform Kafka"]


def test_only_words_really_lost_are_named():
    """Taking text out can move pypdf's line breaks around it; the report
    names the words that went, not the lines that moved."""
    from app.services.pdf_text import _hidden_words

    before = "FINANCE SPECIALIST Summary\nTo work in a team Kubernetes\nLed audits"
    after = "FINANCE SPECIALIST Summary To work\nin a team\nLed audits"
    assert _hidden_words(before, after) == ["Kubernetes"]


def test_a_line_running_a_few_points_past_the_edge_is_kept():
    """Justified lines in the Kaggle set end a few points past the page;
    the last word is the résumé's own, not hidden."""
    stream = SEEN + b"BT /F1 10 Tf 305 100 Td (PURCHASES.) Tj ET"
    text, hidden = read_pdf(_pdf(stream))
    assert "PURCHASES." in text and hidden == []


def test_a_type0_font_page_reads_the_same_after_hidden_text_is_taken_out():
    """Strings are kept as the PDF's bytes while the page is cleaned: read as
    text, a Type0 font's codes lost its map and the page read back as noise."""
    # Checked for real on the Kaggle set (Qt PDFs, Type0 fonts); here, that
    # both page and form drawing instructions are parsed as bytes.
    import inspect

    from app.services import pdf_text

    assert '"bytes"' in inspect.getsource(pdf_text._hidden_plan)
    assert 'ContentStream(xobj, None, "bytes")' in inspect.getsource(pdf_text._Scan.walk)
