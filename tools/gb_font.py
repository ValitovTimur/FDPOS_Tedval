"""Pack the stock 14x14 glyph prefix for the matching native painter."""
from collections import Counter
from struct import pack, unpack_from


GROUP = 16
DICTIONARY = 224
ROWS = 14


def pack_glyphs(source):
    """Keep 224 common row masks in a dictionary. Literal masks take two bytes."""
    if len(source) % (GROUP * ROWS * 2):
        raise ValueError("Expected complete groups of sixteen glyphs")
    masks = [int.from_bytes(source[i:i + 2], "big") for i in range(0, len(source), 2)]
    if any(mask & 7 for mask in masks):
        raise ValueError("Unexpected pixels beyond the thirteen drawn columns")
    common = [mask for mask, _ in Counter(masks).most_common(DICTIONARY)]
    lookup = {mask: i for i, mask in enumerate(common)}
    data = bytearray()
    offsets = []
    glyph_count = len(masks) // ROWS
    header_len = glyph_count // GROUP * 4 + DICTIONARY * 2
    for glyph in range(glyph_count):
        if glyph % GROUP == 0:
            offsets.append(header_len + len(data))
        record = bytearray()
        for mask in masks[glyph * ROWS:(glyph + 1) * ROWS]:
            if mask in lookup:
                record.append(lookup[mask])
            else:
                bits = mask >> 3
                record.extend((DICTIONARY + (bits >> 8), bits & 255))
        data.append(len(record))
        data.extend(record)
    archive = pack(f"<{len(offsets)}I{DICTIONARY}H", *offsets, *common) + data
    # Verify both the index and every row in the same representation as flash.
    for glyph in range(glyph_count):
        pos = unpack_from("<I", archive, glyph // GROUP * 4)[0]
        for _ in range(glyph % GROUP):
            pos += 1 + archive[pos]
        end = pos + 1 + archive[pos]
        pos += 1
        for row in range(ROWS):
            code = archive[pos]
            pos += 1
            if code < DICTIONARY:
                mask = unpack_from("<H", archive, len(offsets) * 4 + code * 2)[0]
            else:
                mask = ((code - DICTIONARY) * 256 + archive[pos]) << 3
                pos += 1
            if mask != masks[glyph * ROWS + row]:
                raise ValueError(f"Glyph {glyph}, row {row} does not match stock")
        if pos != end:
            raise ValueError(f"Glyph {glyph} length mismatch")
    return archive
