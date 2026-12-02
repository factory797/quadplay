# Updates quadplay fonts from the original format
# to the 2021-10-14 format

# Python standard library
import math, operator, sys
from collections.abc import Callable

# quadplay
import workjson
from vendor import png

    
class Image:
    width = 0
    height = 0

    tile_width = 0
    tile_height = 0

    rows = 0
    cols = 0
    
    layout = ''
    
    # row major, 1 channel per pixel
    data: list[int] = []
    
    def __init__(self, width: int = 0, height: int = 0, filename: str | None = None):
        if width == 0:
            tmp = png.Reader(filename=filename).asRGBA8()
            self.width = tmp[0]
            self.height = tmp[1]
            self.data = [value for row in tmp[2] for value in row[::4]]
        else:
            self.width = width
            self.height = height
            self.data = [0] * (width * height)
            

    def save(self, filename: str):
        # pypng requires a 2D array
        array = [self.data[(y * self.width):((y + 1) * self.width)] for y in range(0, self.height)]

        # pypng can only save once from an image (!), so creating a
        # new one on each call is actually the best we could do
        png.from_array(array, 'L').save(filename)


    def copy_tiles(self, dst_x: int, dst_y: int, src: 'Image', src_x: int, src_y: int, width: int = 1, height: int = 1, operator: Callable[[int, int], int] | None = None):
        self.copy(dst_x * self.tile_width, dst_y * self.tile_height, src, src_x * src.tile_width, src_y * src.tile_height, src.tile_width * width, src.tile_height * height, operator)

        
    def copy(self, dst_x: int, dst_y: int, src: 'Image', src_x: int, src_y: int, width: int, height: int, operator: Callable[[int, int], int] | None):
        
        for y in range(0, height):
            s = (src_y + y) * src.width + src_x
            d = (dst_y + y) * self.width + dst_x
            if operator == None:
                # Copy
                self.data[d : d + width] = src.data[s : s + width]
            else:
                self.data[d : d + width] = map(operator, self.data[d : d + width], src.data[s : s + width])

        
OLD_LAYOUT = """
ABCDEFGHIJKLMNOPQRSTUVWXYZ↑↓;:,.
abcdefghijklmnopqrstuvwxyz←→<>◀▶
0123456789+-()~!@#$%^&*_=?¥€£¬∩∪
⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ᵃᵝⁱʲˣᵏᵘⁿ≟≠≤≥≈{}[]★
ᵈᵉʰᵐᵒʳˢᵗⓌⒶⓈⒹⒾⒿⓀⓁ⍐⍇⍗⍈ⓛⓡ▼∈∞°¼½¾⅓⅔⅕
«»ΓΔмнкΘ¿¡Λ⊢∙Ξ×ΠİΣ♆ℵΦ©ΨΩ∅ŞĞ\\/|`'
αβγδεζηθικλμνξ§πρστυϕχψωςşğ⌊⌋⌈⌉"
ÆÀÁÂÃÄÅÇÈÉÊËÌÍÎÏØÒÓÔÕÖŒÑẞÙÚÛÜБ✓Д
æàáâãäåçèéêëìíîïøòóôõöœñßùúûüбгд
ЖЗИЙЛПЦЧШЩЭЮЯЪЫЬ±⊗↖↗втⓔ⦸ⓝⓗ○●◻◼△▲
жзийлпцчшщэюяъыь∫❖↙↘…‖ʸᶻⓩ⑤⑥♠♥♣♦✜
ⓐⓑⓒⓓⓕⓖⓟⓠⓥⓧⓨ⬙⬗⬖⬘Ⓞ⍍▣⧉☰⒧⒭①②③④⑦⑧⑨⓪⊖⊕
␣Ɛ⏎ҕﯼડƠ⇥
⬁⬀⌥     """[1:]

NEW_LAYOUT = '''
ABCDEFGHIJKLMNOPQRSTUVWXYZ↑↓;:,.
abcdefghijklmnopqrstuvwxyz←→<>`'
0123456789+-()~!@#$%^&*_=?¼½¾⅓⅔⅕
⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ᵃᵝᵈᵉʰⁱʲᵏᵐⁿᵒʳˢᵗᵘˣʸᶻ
αβγδεζηθικλμνξ§πρστυϕχψωςΓΔΘΛΞΠİ
‘ÀàÈèÒòÌìÙùŁłŚŠŞśšşØẞБДҐΣΦΨΩ{}[]
´ÁáÉéÓóÍíÚúĆćŽžŹźŻżøßбдґ©\\/|⌈⌉⌊⌋
ˆÂâÊêÔôÎîÛûÑñЖЗИЙЛПЦЧШЩЄЭЮЯЪЫЬÆŒ
̈ÄäËëÖöÏïÜüŃńжзийлпцчшщєэюяъыьæœ
˚ÅåŘřĎďÝýŮůŇň±⊗↖↗ ○●◻◼△▲▼◀▶внкмт
˜ÃãĘęÕõЎўÇç¥€∫❖↙↘…‖♠♥♣♦✜★∞∅«»°∩∪
ˇĄąĚěŤťĞğČč£✓г≟≠≤≥≈"¿¡¬⊢∙×∈♆ℵ   
■ⓆⓏⓌⒶⓈⒹⒾⒿⓀⓁ⍐⍇⍗⍈ⓛⓡ①②③④⑤⑥⑦⑧⑨⓪⊖⊕⓵⒜ 
◉ⓐⓑⓒⓓⓔ⓷ⓕⓖⓗⓜⓝⓟⓠⓤⓥⓧⓨⓩ⦸⬙⬗⬖⬘Ⓞ⍍▣⧉☰⒧⒭ 
␣Ɛ⏎ҕﯼડƠ⇥
⬁⬀⌥     '''[1:]

            
# Return the char at (x, y)
def layout_char(x: int, y: int, layout: str) -> str:
    cols = layout.index('\n')
    i = x + (cols + 1) * y
    return layout[i]


# Returns (tile_x, tile_y). If not found throws ValueError
def find_tile(layout: str, char: str) -> tuple[int, int]:
    cols = layout.index('\n')
    i = layout.index(char)
    return (i % (cols + 1), math.floor(i / (cols + 1)))


# Number of rows at the bottom of NEW_LAYOUT that are copied whole from the old font
NEW_FONT_SPECIAL_ROWS = 2

# (character, source character) of the accents, which are generated poorly but as a rough start
GENERATED_ACCENTS = (('ˆ', '^'), ('‘', '`'), ('˚', '°'), ('˜', '~'))

# (character, filled character, source character) of the inverted characters: the filled
# character xor the source character
GENERATED_INVERTED = (('Ⓠ', '■', 'Q'), ('Ⓩ', '■', 'Z'), ('⓷', '◉', 'è'), ('⒜', '◉', 'à'),
                      ('ⓤ', '◉', 'ù'), ('⓵', '◉', '!'), ('ⓜ', '◉', 'm'))


# Set the layout, grid size, and tile size of `image` from `layout`. A tile size of None
# divides the image evenly into the grid.
def set_layout(image: Image, layout: str, tile_width: int | None = None, tile_height: int | None = None) -> Image:
    image.layout = layout
    image.cols = layout.index('\n')
    image.rows = layout.count('\n') + 1
    image.tile_width = tile_width if tile_width is not None else math.floor(image.width / image.cols)
    image.tile_height = tile_height if tile_height is not None else math.floor(image.height / image.rows)
    return image


# Copy the tile of `src_char` to the tile of `dst_char` within `image`, combined by `operator`
def copy_char(image: Image, dst_char: str, src_char: str, operator: Callable[[int, int], int] | None = None):
    image.copy_tiles(*find_tile(image.layout, dst_char), image, *find_tile(image.layout, src_char), 1, 1, operator)


# Fill the tile of `char` with the union of the tiles `first` through `last - 1` to its right
def fill_char(image: Image, char: str, first: int, last: int):
    (tile_x, tile_y) = find_tile(image.layout, char)
    for i in range(first, last):
        image.copy_tiles(tile_x, tile_y, image, tile_x + i, tile_y, 1, 1, operator.or_)


def font_update(filename_base: str):
    meta = workjson.load(filename_base + '.font.json')
    if 'format' in meta:
        print('Cannot update ' + filename_base + '.font.json because is already in the new format')
        return
    else:
        print(filename_base + '.font.json')
    
    # update the format
    meta['format'] = '20211015'

    src = set_layout(Image(filename=filename_base + '.png'), OLD_LAYOUT)
    dst_cols = NEW_LAYOUT.index('\n')
    dst_rows = NEW_LAYOUT.count('\n') + 1
    dst = set_layout(Image(dst_cols * src.tile_width, dst_rows * src.tile_height), NEW_LAYOUT, src.tile_width, src.tile_height)

    for dst_tile_y in range(0, dst.rows - NEW_FONT_SPECIAL_ROWS):
        for dst_tile_x in range(0, dst.cols):
            char = layout_char(dst_tile_x, dst_tile_y, dst.layout)
            if char != ' ' and char in src.layout:
                dst.copy_tiles(dst_tile_x, dst_tile_y, src, *find_tile(src.layout, char))

    # Copy the last rows whole
    dst.copy_tiles(0, dst.rows - NEW_FONT_SPECIAL_ROWS, src, 0, src.rows - NEW_FONT_SPECIAL_ROWS, src.cols, NEW_FONT_SPECIAL_ROWS)

    # Generate new required characters. The others can be produced on load
    fill_char(dst, '◉', 1, 32)
    fill_char(dst, '■', 3, 14)

    for (char, source) in GENERATED_ACCENTS:
        copy_char(dst, char, source)

    for (char, filled, source) in GENERATED_INVERTED:
        copy_char(dst, char, filled)
        copy_char(dst, char, source, operator.xor)

    dst.save(filename_base + '.png')
    workjson.dump(filename_base + '.font.json', meta, indent=4)


if __name__ == '__main__':
    if len(sys.argv) == 1 or sys.argv[1] == '--help':
        print('python3 font-update.py <filename.png> ...')
        sys.exit(0)
    else:
        for filename in sys.argv[1:]:
            if filename.endswith('.png'):
                font_update(filename[:-4])
            else:
                print('Bad font png filename: ', filename)
