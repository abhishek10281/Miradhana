"""
A made-up consolidated account statement (CAS) as a password-protected PDF,
for the `cas` feature check. Laid out like a CAMS detailed CAS, with a fake
PAN, name, e-mail, phone and address so the check can prove none of them
leaves the page. Encrypted with the PDF standard security handler (RC4,
revision 2), which pdf.js opens with the user password.

Nothing here is real: the funds use the demo's made-up ISINs.
"""

import hashlib
import struct

PASSWORD = "fake-cas-pass"
FAKE_PAN = "ABCDE1234F"
FAKE_NAME = "ASHA TESTPERSON"
FAKE_EMAIL = "cas.person@example.com"
FAKE_PHONE = "+919000000000"

LINES: list[list[str]] = [
    ["Consolidated Account Statement"],
    ["01-Jan-2026 To 18-Dec-2026"],
    [f"Email Id: {FAKE_EMAIL}"],
    [FAKE_NAME],
    ["12 EXAMPLE ROAD, TESTNAGAR 400001"],
    [f"Mobile: {FAKE_PHONE}"],
    [f"PAN: {FAKE_PAN}"],
    ["BANYAN Mutual Fund"],
    ["Folio No: 9900112 / 0", f"PAN: {FAKE_PAN}", "KYC: OK  PAN: OK"],
    [FAKE_NAME],
    ["B205RG-BANYAN ELSS TAX SAVER FUND - DIRECT PLAN - ISIN: INF000DEMO03(Advisor: DIRECT)", "Registrar : CAMS"],
    ["Opening Unit Balance: 0.000"],
    ["05-Jan-2026", "Purchase - via Internet", "1,200.00", "10.000", "120.0000", "10.000"],
    ["Closing Unit Balance: 10.000", "NAV on 18-Dec-2026: INR 130.0000", "Total Cost Value: 1,200.00", "Market Value on 18-Dec-2026: INR 1,300.00"],
    ["MEADOW Mutual Fund"],
    ["Folio No: 7654321", f"PAN: {FAKE_PAN}", "KYC: OK  PAN: OK"],
    [FAKE_NAME],
    ["M110-MEADOW LIQUID FUND - DIRECT PLAN - GROWTH"],
    ["- ISIN: INF000DEMO09(Advisor: DIRECT)", "Registrar : KFINTECH"],
    ["Opening Unit Balance: 0.000"],
    ["02-Feb-2026", "Purchase", "58,000.00", "25.500", "2,274.5098", "25.500"],
    ["Closing Unit Balance: 25.500", "NAV on 18-Dec-2026: INR 2,400.0000", "Total Cost Value: 58,000.00", "Market Value on 18-Dec-2026: INR 61,200.00"],
    ["M220-MEADOW SHORT TERM FUND - DIRECT PLAN - ISIN: INF000DEMO10(Advisor: DIRECT)", "Registrar : KFINTECH"],
    ["Opening Unit Balance: 12.000"],
    ["10-Mar-2026", "Redemption", "-14,400.00", "-12.000", "1,200.0000", "0.000"],
    ["Closing Unit Balance: 0.000", "NAV on 18-Dec-2026: INR 1,250.0000", "Total Cost Value: 0.00", "Market Value on 18-Dec-2026: INR 0.00"],
    ["Page 1 of 1"],
]
"""Each inner list is one line of the statement; its pieces sit side by side, as columns do in a real CAS."""

# The 32-byte padding string of the PDF standard security handler.
PADDING = bytes.fromhex("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A")
PERMISSIONS = -44


def rc4(key: bytes, data: bytes) -> bytes:
    """RC4, as the PDF standard security handler uses it."""
    state = list(range(256))
    swap = 0
    for index in range(256):
        swap = (swap + state[index] + key[index % len(key)]) % 256
        state[index], state[swap] = state[swap], state[index]
    output = bytearray()
    first = second = 0
    for byte in data:
        first = (first + 1) % 256
        second = (second + state[first]) % 256
        state[first], state[second] = state[second], state[first]
        output.append(byte ^ state[(state[first] + state[second]) % 256])
    return bytes(output)


def padded(password: str) -> bytes:
    """A password padded (or cut) to 32 bytes."""
    return (password.encode("latin-1") + PADDING)[:32]


def escape(text: str) -> str:
    """A PDF literal string body."""
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def fake_cas_pdf(password: str = PASSWORD) -> bytes:
    """The statement as PDF bytes, encrypted so it opens only with `password`."""
    file_id = hashlib.md5(b"miradhana-fake-cas").digest()
    owner_entry = rc4(hashlib.md5(padded("owner-" + password)).digest()[:5], padded(password))
    file_key = hashlib.md5(padded(password) + owner_entry + struct.pack("<i", PERMISSIONS) + file_id).digest()[:5]
    user_entry = rc4(file_key, PADDING)

    def object_key(number: int) -> bytes:
        return hashlib.md5(file_key + struct.pack("<i", number)[:3] + b"\x00\x00").digest()[:10]

    commands = ["BT /F1 8 Tf"]
    top = 800
    for line in LINES:
        left = 30
        for piece in line:
            commands.append(f"1 0 0 1 {left} {top} Tm ({escape(piece)}) Tj")
            left += 12 + int(len(piece) * 4.8)
        top -= 14
    commands.append("ET")
    content = "\n".join(commands).encode("latin-1")

    objects: dict[int, bytes] = {
        1: b"<< /Type /Catalog /Pages 2 0 R >>",
        2: b"<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
        3: b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        4: b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1400 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>",
    }
    encrypted = rc4(object_key(5), content)
    objects[5] = b"<< /Length " + str(len(encrypted)).encode() + b" >>\nstream\n" + encrypted + b"\nendstream"
    objects[6] = (f"<< /Filter /Standard /V 1 /R 2 /O <{owner_entry.hex()}> /U <{user_entry.hex()}> /P {PERMISSIONS} >>").encode()

    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = {}
    for number in sorted(objects):
        offsets[number] = len(output)
        output += f"{number} 0 obj\n".encode() + objects[number] + b"\nendobj\n"
    xref_at = len(output)
    output += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for number in sorted(objects):
        output += f"{offsets[number]:010d} 00000 n \n".encode()
    output += (f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R /Encrypt 6 0 R /ID [<{file_id.hex()}> <{file_id.hex()}>] >>\nstartxref\n{xref_at}\n%%EOF\n").encode()
    return bytes(output)


if __name__ == "__main__":
    import sys

    target = sys.argv[1] if len(sys.argv) > 1 else "/tmp/fake-cas.pdf"
    with open(target, "wb") as handle:
        handle.write(fake_cas_pdf())
    print(target)
