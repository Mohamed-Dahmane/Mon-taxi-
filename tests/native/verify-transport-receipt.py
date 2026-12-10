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
modern = {}
for name in ("modern-cash", "modern-card", "modern-corrected"):
    pdf, png = (base / (name + suffix) for suffix in (".pdf", ".png"))
    assert pdf.read_bytes().startswith(b"%PDF")
    assert png.read_bytes().startswith(bytes.fromhex("89504e470d0a1a0a"))
    s = re.sub(r"\s+", " ", subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"], text=True))
    assert re.search(r"TRANSPORT TAXI .*PAYMENT RECEIPT .*Friday, 11 December 2026 .*PICK-UP .*DESTINATION .*TOTAL PAID .*PAYMENT METHOD", s), s
    assert "Not a taxi-meter ticket or VAT invoice." in s
    assert not re.search(r"SAMPLE|BRUSSELS · BELGIUM|EXCLUDED-|Taximo|23:10|00:10|Signature",s,re.I),s
    expected = "76,40" if name.endswith("corrected") else "64,80"
    assert expected + " €" in s and ("Card" if name.endswith("card") else "Cash") in s, s
    doc=ET.fromstring(subprocess.check_output(["pdftotext", "-bbox", str(pdf), "-"]))
    pages=doc.findall(".//{*}page")
    assert len(pages)==1 and float(pages[0].get("width"))==227
    height=float(pages[0].get("height"))
    for word in pages[0].findall(".//{*}word"):
        assert 12 <= float(word.get("xMin")) < float(word.get("xMax")) <= 215, word.text
        assert 12 <= float(word.get("yMin")) < float(word.get("yMax")) < height-12, word.text
    if not name.endswith("corrected"):
        assert height==337, height
        words=pages[0].findall(".//{*}word")
        amount=next(w for w in words if w.text==expected)
        assert 215<float(amount.get("yMin"))<238
        assert float(amount.get("yMax"))-float(amount.get("yMin"))>25
    modern[name]=s
assert modern["modern-cash"].replace("cash:TEST","CARD-TEST").replace("METHOD Cash","METHOD Card")==modern["modern-card"]
assert all(x in modern["modern-corrected"] for x in ("End pickup","End dropoff","End note","Original total: 64,80 €","Refund recorded: 2,50 €"))
print("Transport Taxi : nouveau modèle commun contrôlé ; relecture 2275, PDF/PNG, 80 mm, longues adresses, date, correction et remboursement.")

headers = {}
for name, code, method in (("numbered-cash","ESP-15000","Cash"),("numbered-card","CB-15001","Card"),("numbered-corrected","ESP-15000-R1","Cash")):
    pdf, png = (base / (name + suffix) for suffix in (".pdf", ".png"))
    assert png.read_bytes().startswith(bytes.fromhex("89504e470d0a1a0a"))
    s = re.sub(r"\s+", " ", subprocess.check_output(["pdftotext","-layout",str(pdf),"-"],text=True))
    assert "No. "+code in s and "PAYMENT METHOD "+method in s, s
    assert not re.search(r"PRIVATE|cash:TEST|CARD-TEST|rectif:|supplementary payment|taxi-meter|VAT invoice",s,re.I),s
    data=ET.fromstring(subprocess.check_output(["pdftotext","-bbox",str(pdf),"-"]))
    page=data.find(".//{*}page")
    assert float(page.get("width"))==227
    if name.endswith("corrected"):
        assert "Original receipt: ESP-15000" in s and "Refund recorded: 2,50 €" in s
    else:
        assert float(page.get("height"))==284
        assert s.strip().endswith("PAYMENT METHOD "+method),s
        word=next(w for w in page.findall(".//{*}word") if w.text==code)
        assert 65<float(word.get("yMin"))<81,word.attrib
        assert float(word.get("xMax"))<=215,word.attrib
    headers[name]=s
assert headers["numbered-cash"].replace("ESP-15000","CB-15001").replace("METHOD Cash","METHOD Card")==headers["numbered-card"]
print("Numéros clients 80 mm : ESP-15000, CB-15001 et rectificatif ESP-15000-R1, références techniques non imprimées.")
