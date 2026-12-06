"""Thermal Renderer — renders card data to a 1-bit image for Phomemo thermal printers."""

import os
import textwrap
from PIL import Image, ImageDraw, ImageFont

DEFAULT_PRINT_WIDTH = 576
PADDING = 12
RULE_HEIGHT = 1
_WINDOWS_FONT_DIR = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")

# Font search paths — DejaVu Sans preferred (spec requirement), Arial as fallback
_BOLD_FONTS = [
    os.path.expanduser("~/Library/Fonts/DejaVuSans-Bold.ttf"),  # brew --cask font-dejavu
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",     # Linux
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",        # macOS fallback
    os.path.join(_WINDOWS_FONT_DIR, "arialbd.ttf"),             #  Windows fallback
]
_REGULAR_FONTS = [
    os.path.expanduser("~/Library/Fonts/DejaVuSans.ttf"),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    os.path.join(_WINDOWS_FONT_DIR, "arial.ttf"),
]


def _find_font(bold: bool = False) -> str | None:
    candidates = _BOLD_FONTS if bold else _REGULAR_FONTS
    for path in candidates:
        if os.path.exists(path):
            return path
    return None


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = _find_font(bold)
    if path:
        return ImageFont.truetype(path, size)
    return ImageFont.load_default(size=size)


def _text_width(text: str, font: ImageFont.FreeTypeFont | ImageFont.ImageFont) -> int:
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0]


def _wrap_text(
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
    break_long_words: bool = True,
) -> list[str]:
    words = text.split()
    lines = []
    current_line = ""
    for word in words:
        test = f"{current_line} {word}".strip()
        if _text_width(test, font) <= max_width:
            current_line = test
        else:
            if current_line:
                lines.append(current_line)
            current_line = ""
            while break_long_words and _text_width(word, font) > max_width:
                split_at = len(word)
                while split_at > 1 and _text_width(word[:split_at], font) > max_width:
                    split_at -= 1
                lines.append(word[:split_at])
                word = word[split_at:]
            current_line = word
    if current_line:
        lines.append(current_line)
    return lines or [""]


def render_card(card: dict, art_image: Image.Image | None = None, print_width: int = DEFAULT_PRINT_WIDTH) -> Image.Image:
    content_width = print_width - (PADDING * 2)
    name_size = 36
    name_font = _load_font(name_size, bold=True)
    type_font = _load_font(26, bold=False)
    text_font = _load_font(24, bold=False)
    pt_font = _load_font(34, bold=True)

    # Prepare art if provided — scale to full width, convert to grayscale
    art_height = 0
    if art_image is not None:
        art_image = art_image.convert("L")
        art_ratio = art_image.height / art_image.width
        art_image = art_image.resize((print_width, int(print_width * art_ratio)))
        art_height = art_image.height

    name_str = card["name"]
    mana_str = card.get("manaCost", "")
    name_height = name_font.getbbox("Ay")[3] - name_font.getbbox("Ay")[1]
    name_lines = _wrap_text(name_str, name_font, content_width, break_long_words=False)
    # Shrink the name font until every wrapped line fits the printable width.
    while (
        any(_text_width(line, name_font) > content_width for line in name_lines)
        and name_size > 1
    ):
        name_size -= 1
        name_font = _load_font(name_size, bold=True)
        name_height = name_font.getbbox("Ay")[3] - name_font.getbbox("Ay")[1]
        name_lines = _wrap_text(
            name_str, name_font, content_width, break_long_words=False
        )

    mana_font = _load_font(name_size, bold=True)
    if mana_str and _text_width(mana_str, mana_font) > content_width:
        mana_size = name_size
        while _text_width(mana_str, mana_font) > content_width and mana_size > 1:
            mana_size -= 1
            mana_font = _load_font(mana_size, bold=True)
    mana_height = mana_font.getbbox("Ay")[3] - mana_font.getbbox("Ay")[1]
    # Keep mana beside the name only when the name is one line and both fit with a gap.
    same_header_line = (
        bool(mana_str)
        and len(name_lines) == 1
        and _text_width(name_str, name_font)
        + _text_width(mana_str, mana_font)
        + 12
        <= content_width
    )
    header_height = len(name_lines) * (name_height + 4) + 4
    if same_header_line:
        header_height = name_height + 8
    elif mana_str:
        header_height += mana_height + 4

    type_str = card.get("type", "")
    type_lines = _wrap_text(type_str, type_font, content_width)
    type_height = type_font.getbbox("Ay")[3] - type_font.getbbox("Ay")[1]
    type_block_height = (type_height + 4) * len(type_lines) + 6

    rules_text = card.get("text", "")
    rules_lines = []
    if rules_text:
        for paragraph in rules_text.split("\n"):
            rules_lines.extend(_wrap_text(paragraph, text_font, content_width))
        text_line_height = text_font.getbbox("Ay")[3] - text_font.getbbox("Ay")[1]

    power = card.get("power", "")
    toughness = card.get("toughness", "")
    pt_height = 0
    if power and toughness:
        pt_str = f"{power} / {toughness}"
        pt_height = pt_font.getbbox("Ay")[3] - pt_font.getbbox("Ay")[1]
        pt_size = 34
        # Reduce the stats font until the combined power/toughness fits.
        while _text_width(pt_str, pt_font) > content_width and pt_size > 1:
            pt_size -= 1
            pt_font = _load_font(pt_size, bold=True)
            pt_height = pt_font.getbbox("Ay")[3] - pt_font.getbbox("Ay")[1]

    y = header_height + RULE_HEIGHT + 6
    if art_height:
        y += art_height + 6 + RULE_HEIGHT + 6
    y += type_block_height + RULE_HEIGHT + 6
    if rules_lines:
        y += (text_line_height + 4) * len(rules_lines) + 6
        y += RULE_HEIGHT + 6
    if power and toughness:
        y += pt_height + 8

    total_height = y + 4

    img = Image.new("L", (print_width, total_height), 255)
    draw = ImageDraw.Draw(img)
    y = 0

    if same_header_line:
        draw.text((PADDING, y), name_lines[0], font=name_font, fill=0)
        mana_w = _text_width(mana_str, mana_font)
        draw.text(
            (print_width - PADDING - mana_w, y), mana_str, font=mana_font, fill=0
        )
        y += name_height + 8
    else:
        for line in name_lines:
            draw.text((PADDING, y), line, font=name_font, fill=0)
            y += name_height + 4
        y += 4
        # When the header cannot share a line, place the mana cost below the name.
        if mana_str:
            mana_w = _text_width(mana_str, mana_font)
            draw.text(
                (print_width - PADDING - mana_w, y), mana_str, font=mana_font, fill=0
            )
            y += mana_height + 4

    draw.line([(PADDING, y), (print_width - PADDING, y)], fill=0, width=RULE_HEIGHT)
    y += RULE_HEIGHT + 6

    # Paste art after name line
    if art_image is not None:
        img.paste(art_image, (0, y))
        y += art_height + 6
        draw.line([(PADDING, y), (print_width - PADDING, y)], fill=0, width=RULE_HEIGHT)
        y += RULE_HEIGHT + 6

    for line in type_lines:
        draw.text((PADDING, y), line, font=type_font, fill=0)
        y += type_height + 4
    y += 6

    draw.line([(PADDING, y), (print_width - PADDING, y)], fill=0, width=RULE_HEIGHT)
    y += RULE_HEIGHT + 6

    if rules_lines:
        text_line_height = text_font.getbbox("Ay")[3] - text_font.getbbox("Ay")[1]
        for line in rules_lines:
            draw.text((PADDING, y), line, font=text_font, fill=0)
            y += text_line_height + 4
        y += 6
        draw.line([(PADDING, y), (print_width - PADDING, y)], fill=0, width=RULE_HEIGHT)
        y += RULE_HEIGHT + 6

    if power and toughness:
        pt_str = f"{power} / {toughness}"
        pt_bbox = pt_font.getbbox(pt_str)
        pt_w = pt_bbox[2] - pt_bbox[0]
        draw.text((print_width - PADDING - pt_w, y), pt_str, font=pt_font, fill=0)

    return img.convert("1")


if __name__ == "__main__":
    import argparse
    import json
    import sys
    from pathlib import Path

    parser = argparse.ArgumentParser(description="Thermal Renderer CLI")
    parser.add_argument("--card", help="Card name to render (requires --file)")
    parser.add_argument("--mv", type=int, help="Render a random creature at this MV (requires --file)")
    parser.add_argument("--file", default=str(Path.home() / "Downloads" / "AtomicCards.json"),
                        help="Path to AtomicCards.json")
    parser.add_argument("--output", default="debug_output.png", help="Output PNG path")
    args = parser.parse_args()

    if args.card or args.mv is not None:
        from momir.card_store import CardStore
        store = CardStore.from_file(args.file)
        if args.card:
            creature = None
            for mv_list in store._index.values():
                for c in mv_list:
                    if c["name"].lower() == args.card.lower():
                        creature = c
                        break
                if creature:
                    break
            if not creature:
                print(f"Card not found: {args.card}")
                sys.exit(1)
        else:
            creature = store.get_random_creature(args.mv, include_funny=True)
            if not creature:
                print(f"No creatures at MV {args.mv}")
                sys.exit(1)
    else:
        creature = {
            "name": "Tarmogoyf",
            "manaValue": 2.0,
            "type": "Creature — Lhurgoyf",
            "power": "*",
            "toughness": "1+*",
            "text": "Tarmogoyf's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.",
            "manaCost": "{1}{G}",
        }

    print(f"Rendering: {creature['name']}")
    img = render_card(creature)
    img.save(args.output)
    print(f"Saved {img.width}x{img.height} 1-bit image to {args.output}")
