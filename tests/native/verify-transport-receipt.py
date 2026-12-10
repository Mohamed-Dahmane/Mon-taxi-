from pathlib import Path
import re, subprocess, sys
from xml.etree import ElementTree as ET

base = Path(sys.argv[1])
texts = {}
for name in ("cash", "card", "corrected"):
    pdf, png = (base / (name + suffix) for suffix in (".pdf", ".png"))
    assert pdf.read_bytes().startswith(b"%PDF")
    assert png.read_bytes().startswith(bytes.fromhex("89504e470d0a1a0a"))
    s = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"], text=True)
    s = re.sub(r"\s+", " ", s)
    assert all(x in s for x in ["PAYMENT RECEIPT", "FRIDAY 11 December 2026", "PICK-UP ADDRESS",
                                "DESTINATION ADDRESS", "TOTAL PAID", "PAYMENT METHOD",
                                "Thank you for travelling with us.", "Not a taxi-meter ticket or VAT invoice."]), s
    assert not re.search(r"EXCLUDED-|Taximo|23:10|00:10|VAT INCLUDED|Signature", s, re.I), s
    assert ("CARD" if name == "card" else "CASH") + " · PAID" in s, s
    assert ("76,40" if name == "corrected" else "64,80") + " €" in s, s
    data = ET.fromstring(subprocess.check_output(["pdftotext", "-bbox", str(pdf), "-"]))
    pages = data.findall(".//{*}page")
    assert len(pages) == 1 and float(pages[0].get("width")) == 227
    for word in pages[0].findall(".//{*}word"):
        assert 1 <= float(word.get("xMin")) < float(word.get("xMax")) <= 226, word.text
        assert 1 <= float(word.get("yMin")) < float(word.get("yMax")) < float(pages[0].get("height")), word.text
    texts[name] = s
assert texts["cash"].replace("cash:TEST", "CARD-TEST").replace("CASH · PAID", "CARD · PAID") == texts["card"]
assert all(x in texts["corrected"] for x in ("End pickup", "End dropoff", "End note", "Original total: 64,80 €", "Refund recorded: 2,50 €"))
print("Android PDF + PNG : espèces et carte identiques hors mode/réf. ; 80 mm, date Bruxelles, longues adresses, rectificatif sans découpe.")
