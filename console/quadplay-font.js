/* Copyright 2026 Shmuel Ravensky, 2019-2025 Morgan McGuire. LGPL 3.0 License */
"use strict";
/**
 \file quadplay-font.js

 Font utility routines for both runtime and tools.

  - packFont

*/

/********************************************************************************************/

// This code block uses specific unicode characters in the strings.
// Keep each exact character: the alias map at the bottom maps
// similar-looking characters to these. Strings that look identical
// in the source may differ!
//
// The final row is short because it contains the four-wide characters
//
// Map character to canonical character.
const fontMap = {};
const fontSubscriptChars = '₀₁₂₃₄₅₆₇₈₉₊₋₍₎ₐᵦₑₕᵢⱼₖₘₙₒᵣₛₜᵤₓ';
// Map a subscript to the corresponding superscript. Note that there
// are OTHER superscripts that have no corresponding subscript.
const fontSuperscriptChars = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ᵃᵝᵉʰⁱʲᵏᵐⁿᵒʳˢᵗᵘˣ';
const fontChars =
`ABCDEFGHIJKLMNOPQRSTUVWXYZ↑↓;:,.
abcdefghijklmnopqrstuvwxyz←→<>\`'
0123456789+-()~!@#$%^&*_=?¼½¾⅓⅔⅕
⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ᵃᵝᵈᵉʰⁱʲᵏᵐⁿᵒʳˢᵗᵘˣʸᶻ
αβγδεζηθικλμνξ§πρστυϕχψωςΓΔΘΛΞΠİ
‘ÀàÈèÒòÌìÙùŁłŚŠŞśšşØẞБДҐΣΦΨΩ{}[]
´ÁáÉéÓóÍíÚúĆćŽžŹźŻżøßбдґ©\\/|⌈⌉⌊⌋
ˆÂâÊêÔôÎîÛûÑñЖЗИЙЛПЦЧШЩЄЭЮЯЪЫЬÆŒ
̈ÄäËëÖöÏïÜüŃńжзийлпцчшщєэюяъыьæœ
˚ÅåŘřĎďÝýŮůŇň±⊗↖↗♡○●◻◼△▲▼◀▶вн♢мт
˜ÃãĘęÕõЎўÇç¥€∫❖↙↘…‖♠♥♣♦✜★∞∅«»°∩∪
ˇĄąĚěŤťĞğČč£✓г≟≠≤≥≈"¿¡¬⊢∙×∈♆ℵı¸☆
■ⓆⓏⓌⒶⓈⒹⒾⒿⓀⓁ⍐⍇⍗⍈ⓛⓡ①②③④⑤⑥⑦⑧⑨⓪⊖⊕⓵⒜Ⓡ
◉ⓐⓑⓒⓓⓔ⓷ⓕⓖⓗⓜⓝⓟⓠⓤⓥⓧⓨⓩ⦸⬙⬗⬖⬘Ⓞ⍍▣⧉☰⒧⒭ 
␣Ɛ⏎ҕﯼડƠ⇥
⬁⬀⌥     `;

// ⒜ = circled à
// ⓷ = circled è
// ⓤ = circled ù
// ⓵ = circled !
// ◉ = default button prompt
// ■ = default arrow prompt
// ‘ = ◌̀. The grave ` is already used for single-quote
//     so we swap their meanings in the font table

// Word forms of last two rows: SPC ENT RET SEL STR SHR OPT TAB / LSH RSH
// This is used by fontgen.
const fontSpecials = {
    '␣':'SPACE',
    'Ɛ':'ENTER',
    '⏎':'RETURN',
    'ҕ':'SELECT',
    'ﯼ':'START',
    'ડ':'SHARE',
    'Ơ':'OPTION',
    '⇥':'TAB',

    '⬁':'L.SHIFT',
    '⬀':'R.SHIFT',
    '⌥':'ALT'};

const FONT_COLS = 32;
// Accounts for the 4x characters on the last two rows, and the missing last newline
const FONT_ROWS = Math.floor((fontChars.length + 1) / (FONT_COLS + 1)) + 2;

// For visualization purposes, all characters that
// can be generated are flagged here.
const fontCharCanBeGenerated = {};

{
    // Build the font map. 
    for (let i = 0; i < fontChars.length; ++i) {
        const c = fontChars[i];
        // Skip newlines and spaces
        if (c !== '\n' && c !== ' ') {
            console.assert(fontMap[c] === undefined);
            fontMap[c] = c;
        }
    }
    
    for (let i = 0; i < fontSubscriptChars.length; ++i) {
        fontMap[fontSubscriptChars[i]] = fontSubscriptChars[i];
    }

    // Add aliased characters. The first character in each string
    // appears in chars above.  The others are ones that should map to
    // it. To disambiguate characters when debugging, use
    // `'◼'.charCodeAt(0).toString(16)`
    
    const aliases = ['aа',
                     'AΑА',
                     'BΒВ',
                     'ÇҪ',
                     'çҫ',
                     'cс',
                     'EΕЕ',
                     'eе',
                     'HНΗ',
                     'IΙІ',
                     'iі',
                     'jј',
                     'JЈ',
                     'KΚК',
                     'MМΜ',
                     'NΝ',
                     'OОΟ',
                     'oοо',
                     'PРΡ',
                     'pр',
                     'sѕ',
                     'SЅ',
                     'TТΤ',
                     'xх',
                     'XΧХ',
                     'YΥ',
                     'yу',
                     'ZΖ',
                     'ΦФ',
                     'ϕф',
                     "'’",
                     'ΓГ',
                     'κк',
                     '∙•',
                     '◻▢□',
                     '◼◼',
                     '-─—━⎯',
                     '△▵',
                     '▲▴',
                     '▼▾',
                     '♥❤🖤💙💚💛💜💖',
                     '♦◆◇',
                     '…⋯',
                     '▶▷⊳ᐅ▹▻',
                     '◀◁⊲ᐊ◃◅⨞',
                     '‖∥𝄁║Ⅱǁ',
                     '⍐⍓⬆️',
                     '⍇⬅️',
                     '⍗⍌⬇️',
                     '⍈➡️'];
    
    for (let i = 0; i < aliases.length; ++i) {
        const a = aliases[i];
        console.assert(fontMap[a[0]] !== undefined, a[0]); // All targets in map
        for (let j = 1; j < a.length; ++j) {
            console.assert(j !== a[0]); // No duplicates!
            fontMap[a[j]] = a[0];
        }
    }

    Object.freeze(fontMap);
}


function isDigit(c) {
    c = c.charCodeAt(0);
    return (c >= 48) && (c <= 57);
}


/** Index is autodetected if not specified */
function computeFontSingleCharacterBounds(srcMask, char_size, bounds, c, index) {
    if (index === undefined) {
        index = fontChars.indexOf(c);
    }
    
    const firstWideGlyph = (FONT_ROWS - 2) * (FONT_COLS + 1);

    const charScale = (index < firstWideGlyph) ? 1 : 4;

    const charX = (index < firstWideGlyph) ?
          (index % (FONT_COLS + 1)) :
          ((index - firstWideGlyph) % (FONT_COLS / 4 + 1));

    const charY = (index < firstWideGlyph) ?
          Math.floor(index / (FONT_COLS + 1)) :
          (Math.floor((index - firstWideGlyph) / (FONT_COLS / 4 + 1)) + (FONT_ROWS - 2));

    // Find tightest non-black bounds on each character
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let y = charY * char_size.y; y < (charY + 1) * char_size.y; ++y) {
        for (let x = charX * char_size.x * charScale; x < (charX + 1) * char_size.x * charScale; ++x) {
            if (array2DGet(srcMask, x, y)) {
                x1 = Math.min(x, x1); y1 = Math.min(y, y1);
                x2 = Math.max(x, x2); y2 = Math.max(y, y2);
            }
        } // for x
    } // for y
    
    let empty = false;
    if (y1 === Infinity) {
        // The entire box was empty. Put both bounds in
        // the center of the box.
        y1 = y2 = ((charY + 0.5) * char_size.y) | 0;
        x1 = x2 = ((charX + 0.5) * char_size.y) | 0;
        empty = true;
    }
    
    const b = {
        x1:x1, y1:y1, x2:x2, y2:y2,
        empty:empty,
        
        // Used to visualize generated characters
        // in art tools
        generated:(bounds[c] && bounds[c].generated),
        
        // Used to simplify generation logic later
        srcX: charX * char_size.x, srcY:charY * char_size.y,
        srcWidth: char_size.x, srcHeight: char_size.y
    };

    bounds[c] = b;

    return b;
}


/** Helper for packFont. Returns [tightY1, tightY2, _charWidth] */
function computeAllFontCharacterBounds(srcMask, char_size, bounds) {
    // Tightest vertical bounding box across all characters
    let tightY1 = Infinity, tightY2 = -Infinity;
    
    // Tightest width across all characters
    let _charWidth = 0;

    for (let charY = 0; charY < FONT_ROWS; ++charY) {
        const charScale = (charY < FONT_ROWS - 2) ? 1 : 4;
        for (let charX = 0; charX < FONT_COLS / charScale; ++charX) {
            const yTile = char_size.y * charY;
            
            // fontChars is actually an extra character wide because
            // it has newlines in it
            const index =
                  charX + Math.min(charY, FONT_ROWS - 2) * (FONT_COLS + 1) +
                  Math.max(charY - (FONT_ROWS - 2), 0) * (FONT_COLS / 4 + 1);
            const c = fontChars[index];
            
            if (c !== ' ') {
                const b = computeFontSingleCharacterBounds(srcMask, char_size, bounds, c, index);
                tightY1 = Math.min(tightY1, b.y1 - yTile);
                tightY2 = Math.max(tightY2, b.y2 - yTile);     
                _charWidth = Math.max(_charWidth, Math.ceil((b.x2 - b.x1 + 1) / charScale));
            } // if not space
        }
    }
    
    // Compute tight bounds on letters so that we can repack.
    return [tightY1, tightY2, _charWidth];
}


/** Called by packFont to generate the accent for dst if needed.
    If shiftY is true, move the source letter up before adding
    the accent (used for Ў)
 */
function packFontGenerateAccent(srcMask, bounds, dst, srcLetter, srcAccent, shiftLetterY) {
    packFontCombine(srcMask, bounds, dst, srcLetter, srcAccent, shiftLetterY ? 'bottom' : '', 'top');
}

function packFontGenerateFraction(srcMask, bounds, dst, srcNumerator, srcDenominator) {
    if (packFontCombine(srcMask, bounds, dst, '/', srcNumerator, '', '', 'left')) {
        packFontCombine(srcMask, bounds, dst, dst, srcDenominator, '', 'bottom', 'right');
    }
}

/** Combines A and B into dst, and then C into dst, all with xAlign. */
function packFontCombineThree(srcMask, bounds, dst, A, B, C, xAlign, operation = bitOr) {
    if (packFontCombine(srcMask, bounds, dst, A, B, '', '', xAlign, operation)) {
        packFontCombine(srcMask, bounds, dst, dst, C, '', '', xAlign, operation);
    }
}

function packFontGenerateTail(srcMask, bounds, dst, A, xAlignTail) {
    packFontCombine(srcMask, bounds, dst, A, '¸', '', 'bottom', xAlignTail);
}

function packFontSuperimpose(srcMask, bounds, dst, A, B) {
    packFontCombine(srcMask, bounds, dst, A, B, '', '');
}

function packFontGenerateTick(srcMask, bounds, dst, A, yAlign = 'top') {
    packFontCombine(srcMask, bounds, dst, A, "'", '', yAlign, 'right');
}


/** Copies one letter, with an optional x or y flip. Used at font load
    time by packFont when generating missing letters at runtime. 
    
    If flipped vertically, the flipping centers to preserve the
    character bounds, unless doing so would go outside of the tile
    bounds.
*/
function packFontCopy(srcMask, bounds, dst, srcA, xSign = 1, ySign = 1) {
    console.assert(Math.abs(ySign) === 1);
    console.assert(Math.abs(xSign) === 1);
    let dstBounds = bounds[dst];
    const srcABounds = bounds[srcA];

    // Used for visualizations
    fontCharCanBeGenerated[dst] = true;
    
    // Nothing to do if the source does not exist or the destination
    // already exists
    if (! dstBounds.empty || srcABounds.empty) { return false; }
    
    // Copy the base letter
    if (xSign === 1 && ySign === 1) {
        array2DSetRect(srcMask, dstBounds.srcX, dstBounds.srcY, srcMask, srcABounds.srcX, srcABounds.srcY, srcABounds.srcWidth, srcABounds.srcHeight);
    } else {
        // Flips

        const distanceFromTop = srcABounds.y1 - srcABounds.srcY;
        const distanceFromBottom = srcABounds.srcY + srcABounds.srcHeight - 1 - srcABounds.y2;
        const dstShiftY = (ySign < 0) ?
              (srcABounds.srcHeight - 1 + distanceFromTop - distanceFromBottom) :
              0;
        for (let y = 0; y < srcABounds.srcHeight; ++y) {
            const srcY = srcABounds.srcY + y, dstY = dstBounds.srcY + y * ySign + dstShiftY;
            for (let x = 0; x < srcABounds.srcWidth; ++x) {
                const srcX = srcABounds.srcX + x, dstX = dstBounds.srcX + x * xSign + ((xSign < 0) ? (srcABounds.srcWidth - 1) : 0);
                const s = array2DGet(srcMask, srcX, srcY);
                array2DSet(srcMask, dstX, dstY, s);
            } // x
        } // y
    }

    // Flag as generated
    dstBounds.generated = true;
    dstBounds.empty = false;

    dstBounds = computeFontSingleCharacterBounds(srcMask, {x:dstBounds.srcWidth, y:dstBounds.srcHeight}, bounds, dst);
    return true;
}


function packFontErode(srcMask, bounds, dst, src) {
    let dstBounds = bounds[dst];
    const srcBounds = bounds[src];

    // Used for visualizations
    fontCharCanBeGenerated[dst] = true;
    
    // Nothing to do if the source does not exist or the destination
    // already exists
    if (! dstBounds.empty || srcBounds.empty) { return false; }
    
    for (let y = 0; y < srcBounds.srcHeight; ++y) {
        const srcY = srcBounds.srcY + y, dstY = dstBounds.srcY + y;
        for (let x = 0; x < srcBounds.srcWidth; ++x) {
            const srcX = srcBounds.srcX + x, dstX = dstBounds.srcX + x;

            // Copy each pixel unless all of its 4-ring neighbors are
            // in bounds and all white.
            if (x === 0 || y === 0 || x === srcBounds.srcWidth - 1 || y === srcBounds.srcHeight - 1 ||
                ! array2DGet(srcMask, srcX - 1, srcY) ||
                ! array2DGet(srcMask, srcX + 1, srcY) ||
                ! array2DGet(srcMask, srcX, srcY - 1) ||
                ! array2DGet(srcMask, srcX, srcY + 1)) {
                const s = array2DGet(srcMask, srcX, srcY);
                array2DSet(srcMask, dstX, dstY, s);
            }
        } // x
    } // y

    // Flag as generated
    dstBounds.generated = true;
    dstBounds.empty = false;

    dstBounds = computeFontSingleCharacterBounds(srcMask, {x:dstBounds.srcWidth, y:dstBounds.srcHeight}, bounds, dst);
    return true;
}


/** Helper for the other packFontGenerate methods. srcB may be the
    empty string. srcA may be dst

    Returns true if anything was generated, false if the character
    already existed
 */
function packFontCombine(srcMask, bounds, dst, srcA, srcB, yAlignA, yAlignB, xAlignB, operation = bitOr) {
    // Used for visualizations
    fontCharCanBeGenerated[dst] = true;

    let dstBounds = bounds[dst];
    let srcABounds = bounds[srcA];

    // Nothing to do if the source does not exist or the destination
    // already exists. In the case where the destination is the same
    // as srcA allow execution--this is only used internally for
    // compositing
    if ((! dstBounds.empty && dst !== srcA) || srcABounds.empty) { return false; }

    // Perform the remapping. We use ` to make the calling code more
    // self documenting
    if (srcB === '`') { srcB = '‘'; }

    const srcBBounds = (srcB !== '') ? bounds[srcB] : undefined;

    // Copy the base letter
    if (dst !== srcA) {
        if (yAlignA === 'bottom') {
            const baseline = bounds['E'].y1 - bounds['E'].srcY;
            const yOffsetA = srcABounds.y1 - srcABounds.srcY - baseline;
            array2DSetRect(srcMask,
                           dstBounds.srcX,
                           dstBounds.srcY + yOffsetA,
                           srcMask,
                           srcABounds.srcX,
                           srcABounds.y1,
                           srcABounds.srcWidth,
                           srcABounds.y2 - srcABounds.y1 + 1);
        } else {
            array2DSetRect(srcMask, dstBounds.srcX, dstBounds.srcY, srcMask, srcABounds.srcX, srcABounds.srcY, srcABounds.srcWidth, srcABounds.srcHeight);
        }
        
        // We *could* update the bounds mathematically, but it is easier
        // to just rescan
        dstBounds = computeFontSingleCharacterBounds(srcMask, {x:dstBounds.srcWidth, y:dstBounds.srcHeight}, bounds, dst);
        if (srcA === dst) {
            srcABounds = dstBounds;
        }
    }
    
    // Combine the detail
    if (srcBBounds) {
        // Center the accent
        let xOffsetB = 0;

        if (xAlignB === 'left') {
            xOffsetB = (srcABounds.x1 - srcABounds.srcX) - (srcBBounds.x1 - srcBBounds.srcX) 
        } else if (xAlignB === 'right') {
            // Align the right edges of A and B
            xOffsetB =
                (srcBBounds.srcX + srcBBounds.srcWidth - srcBBounds.x2 - 1) -
                (srcABounds.srcX + srcABounds.srcWidth - srcABounds.x2 - 1);
        } else if (xAlignB === 'after-jam' || xAlignB === 'after') {
            // Overlap the left edge of B with the right edge of A by 1 pixel
            xOffsetB =
                (srcABounds.srcX + srcABounds.srcWidth - srcABounds.x2) -
                (srcBBounds.x1 - srcBBounds.srcX);
            if (xAlignB === 'after') {
                xOffsetB -= 1;
            }
        } else { // Center
            xOffsetB = Math.floor(
                ((srcBBounds.srcWidth - 1) / 2 -
                 ((srcBBounds.x2 + srcBBounds.x1) / 2 - srcBBounds.srcX)) -
                    
                ((srcABounds.srcWidth - 1) / 2 -
                 ((srcABounds.x2 + srcABounds.x1) / 2 - srcABounds.srcX)));
        }
        // Do not offset out of the character box
        xOffsetB = Math.max(xOffsetB, srcBBounds.srcX - srcBBounds.x1);
        xOffsetB = Math.min(xOffsetB, srcBBounds.srcX + srcBBounds.srcWidth - 1- srcBBounds.x2);
    
        let yOffsetB = 0;

        const topA    = srcABounds.y1 - srcABounds.srcY;
        const bottomA = srcABounds.y2 - srcABounds.srcY;
        const topB    = srcBBounds.y1 - srcBBounds.srcY;
        const bottomB = srcBBounds.y2 - srcBBounds.srcY;
        
        if (yAlignB === 'top' || yAlignB === 'top-jam') {
            yOffsetB = topA - bottomB - (yAlignB === 'top-jam' ? 0 : 2);
        } else if (yAlignB === 'bottom') {
            yOffsetB = (srcABounds.y2 - srcABounds.srcY) - (srcBBounds.y2 - srcBBounds.srcY) + 2;
        } else if (yAlignB === 'center') {
            yOffsetB = Math.floor(((bottomA + bottomB) - (topA + topB)) / 2 +
                                  topB - topA);
        }
        
        // Do not offset out of the character box
        yOffsetB = Math.min(
            Math.max(-topB, yOffsetB),
            srcBBounds.srcHeight - (srcBBounds.y2 - srcBBounds.y1 + 1));

        // Because we're using OR, it is ok to copy excess black space
        array2DSetRect(srcMask, dstBounds.srcX + xOffsetB, dstBounds.srcY + yOffsetB, srcMask, srcBBounds.srcX, srcBBounds.srcY, srcBBounds.srcWidth, srcBBounds.srcHeight, operation);
        
        // We *could* update the bounds mathematically, but it is easier
        // to just rescan
        dstBounds = computeFontSingleCharacterBounds(srcMask, {x:dstBounds.srcWidth, y:dstBounds.srcHeight}, bounds, dst);
    }

    // Flag as generated
    dstBounds.generated = true;
    dstBounds.empty = false;

    return true;
}

// packFont() runs these in order when the font height is at least 8
const fontAccentRecipes = Object.freeze([
    [packFontCopy, '‘', "`"],
    [packFontCopy, 'ˆ', '^'],
    [packFontCopy, '˚', '°'],
    [packFontCopy, '˜', '~'],
    [packFontCopy, 'ˇ', 'ˆ', 1, -1],
    [packFontCombine, '̈', '.', '.', '', '', 'after']]);

// Each row is [generator, dst, ...arguments]. packFont() calls
// generator(srcMask, bounds, dst, ...arguments) for each row in order,
// so a row may use characters that earlier rows generated.
const fontRecipes = Object.freeze([
    [packFontCombine, ';', ',', '.', '', 'top', 'right'],
    [packFontGenerateAccent, ':', '.', '.'],

    // Degree from exponent zero
    [packFontCopy, '°', 'ᵒ'],
    [packFontCopy, '■', '◼'],
    [packFontCopy, '◉', '●'],

    [packFontCopy, 'И', 'N', -1],
    [packFontCopy, 'Я', 'R', -1],
    [packFontCopy, 'Є', 'Э', -1],
    [packFontCopy, 'є', 'э', -1],

    [packFontCopy, '↗', '↖', -1],
    [packFontCopy, '↙', '↖', 1, -1],
    [packFontCopy, '↘', '↙', -1],
    [packFontCopy, '▶', '◀', -1],
    [packFontCopy, '→', '←', -1],
    [packFontCopy, '´', '‘', -1],
    [packFontCopy, '>', '<', -1],
    [packFontCopy, ')', '(', -1],
    [packFontCopy, '}', '{', -1],
    [packFontCopy, '⁾', '⁽', -1],
    [packFontCopy, '/', '\\', -1],
    [packFontCopy, '⌉', '⌈', -1],
    [packFontCopy, '⌊', '⌈', 1, -1],
    [packFontCopy, '⌋', '⌊', -1],
    [packFontSuperimpose, '[', '⌊', '⌈'],
    [packFontCopy, ']', '[', -1],
    [packFontCopy, '¿', '?', -1, -1],
    [packFontCopy, '¡', '!', 1, -1],
    [packFontCopy, '↓', '↑', 1, -1],
    [packFontCopy, '▼', '▲', 1, -1],
    [packFontCopy, '∪', '∩', 1, -1],
    // Prefer flipping the union symbol, but if neither is present
    // then flip the letter U
    [packFontCopy, '∩', 'U', 1, -1],
    [packFontCopy, '∪', '∩', 1, -1],

    [packFontGenerateFraction, '¼', '¹', '⁴'],
    [packFontGenerateFraction, '½', '¹', '²'],
    [packFontGenerateFraction, '¾', '⁴', '³'],
    [packFontGenerateFraction, '⅓', '¹', '³'],
    [packFontGenerateFraction, '⅔', '²', '³'],
    [packFontGenerateFraction, '⅕', '¹', '⁵'],

    [packFontGenerateAccent, 'İ', 'I', '.'],

    [packFontGenerateAccent, 'À', 'A', '`'],
    [packFontGenerateAccent, 'à', 'a', '`'],
    [packFontGenerateAccent, 'È', 'E', '`'],
    [packFontGenerateAccent, 'è', 'e', '`'],
    [packFontGenerateAccent, 'Ò', 'O', '`'],
    [packFontGenerateAccent, 'ò', 'o', '`'],
    [packFontGenerateAccent, 'Ì', 'I', '`'],
    [packFontGenerateAccent, 'ì', 'ı', '`'],
    [packFontGenerateAccent, 'Ù', 'U', '`'],
    [packFontGenerateAccent, 'ù', 'u', '`'],
    [packFontGenerateAccent, 'Ś', 'S', '´'],
    [packFontGenerateAccent, 'ś', 'S', '´'],
    [packFontGenerateAccent, 'Š', 'S', 'ˇ'],
    [packFontGenerateAccent, 'š', 's', 'ˇ'],
    [packFontGenerateTail, 'Ş', 'S'],
    [packFontGenerateTail, 'ş', 's'],
    [packFontSuperimpose, 'Ł', 'L', '/'],
    [packFontSuperimpose, 'ł', 'l', '/'],
    [packFontSuperimpose, 'Ø', 'O', '/'],
    [packFontGenerateTick, 'Ґ', 'Γ', 'top-jam'],
    [packFontGenerateTick, 'ґ', 'г', 'top-jam'],
    [packFontSuperimpose, '$', 'S', '|'],
    [packFontGenerateFraction, '%', 'ᵒ', 'ᵒ'],

    [packFontGenerateAccent, 'Á', 'A', '´'],
    [packFontGenerateAccent, 'á', 'a', '´'],
    [packFontGenerateAccent, 'É', 'E', '´'],
    [packFontGenerateAccent, 'é', 'e', '´'],
    [packFontGenerateAccent, 'Ó', 'O', '´'],
    [packFontGenerateAccent, 'ó', 'o', '´'],
    [packFontGenerateAccent, 'Í', 'I', '´'],
    [packFontGenerateAccent, 'í', 'ı', '´'],
    [packFontGenerateAccent, 'Ú', 'U', '´'],
    [packFontGenerateAccent, 'ú', 'u', '´'],
    [packFontGenerateAccent, 'Ć', 'C', '´'],
    [packFontGenerateAccent, 'ć', 'c', '´'],
    [packFontGenerateAccent, 'Ž', 'Z', 'ˇ'],
    [packFontGenerateAccent, 'ž', 'z', 'ˇ'],
    [packFontGenerateAccent, 'Ź', 'Z', '´'],
    [packFontGenerateAccent, 'ź', 'z', '´'],
    [packFontGenerateAccent, 'Ż', 'Z', '.'],
    [packFontGenerateAccent, 'ż', 'z', '.'],
    [packFontSuperimpose, 'ø', 'o', '/'],

    [packFontGenerateAccent, 'Â', 'A', 'ˆ'],
    [packFontGenerateAccent, 'â', 'a', 'ˆ'],
    [packFontGenerateAccent, 'Ê', 'E', 'ˆ'],
    [packFontGenerateAccent, 'ê', 'e', 'ˆ'],
    [packFontGenerateAccent, 'Ô', 'O', 'ˆ'],
    [packFontGenerateAccent, 'ô', 'o', 'ˆ'],
    [packFontGenerateAccent, 'Î', 'I', 'ˆ'],
    [packFontGenerateAccent, 'î', 'ı', 'ˆ'],
    [packFontGenerateAccent, 'Û', 'U', 'ˆ'],
    [packFontGenerateAccent, 'û', 'u', 'ˆ'],
    [packFontGenerateAccent, 'Ñ', 'N', '˜'],
    [packFontGenerateAccent, 'ñ', 'n', '˜'],
    [packFontGenerateAccent, 'Й', 'И', 'ˇ'],
    [packFontSuperimpose, 'Ж', 'X', '|'],
    [packFontCopy, 'З', '3'],
    [packFontCopy, 'П', 'Π'],
    [packFontCombine, 'Æ', 'A', 'E', '', '', 'after-jam'],
    [packFontCombine, 'Œ', 'O', 'E', '', '', 'after-jam'],

    [packFontGenerateAccent, 'Ä', 'A', '̈'],
    [packFontGenerateAccent, 'ä', 'a', '̈'],
    [packFontGenerateAccent, 'Ë', 'E', '̈'],
    [packFontGenerateAccent, 'ë', 'e', '̈'],
    [packFontGenerateAccent, 'Ö', 'O', '̈'],
    [packFontGenerateAccent, 'ö', 'o', '̈'],
    [packFontGenerateAccent, 'Ï', 'I', '̈'],
    [packFontGenerateAccent, 'ï', 'ı', '̈'],
    [packFontGenerateAccent, 'Ü', 'U', '̈'],
    [packFontGenerateAccent, 'ü', 'u', '̈'],
    [packFontGenerateAccent, 'Ń', 'N', '´'],
    [packFontGenerateAccent, 'ń', 'n', '´'],
    [packFontGenerateAccent, 'й', 'и', 'ˇ'],
    [packFontCombine, 'æ', 'a', 'e', '', '', 'after-jam'],
    [packFontCombine, 'œ', 'o', 'e', '', '', 'after-jam'],

    [packFontGenerateAccent, 'Å', 'A', '˚'],
    [packFontGenerateAccent, 'å', 'a', '˚'],
    [packFontGenerateAccent, 'Ř', 'R', 'ˇ'],
    [packFontGenerateAccent, 'ř', 'r', 'ˇ'],
    [packFontGenerateAccent, 'Ď', 'D', 'ˇ'],
    [packFontGenerateTick, 'ď', 'd'],
    [packFontGenerateAccent, 'Ý', 'Y', '´'],
    [packFontGenerateAccent, 'ý', 'y', '´'],
    [packFontGenerateAccent, 'Ů', 'U', '˚'],
    [packFontGenerateAccent, 'ů', 'u', '˚'],
    [packFontGenerateAccent, 'Ň', 'N', 'ˇ'],
    [packFontGenerateAccent, 'ň', 'n', 'ˇ'],
    [packFontErode, '♡', '♥'],
    [packFontErode, '○', '●'],
    [packFontErode, '◻', '◼'],
    [packFontErode, '△', '▲'],
    [packFontErode, '♢', '♦'],
    [packFontSuperimpose, '⊗', '×', '○'],
    [packFontSuperimpose, '±', '+', '_'],

    [packFontGenerateAccent, 'Ã', 'A', '˜'],
    [packFontGenerateAccent, 'ã', 'a', '˜'],
    [packFontGenerateTail, 'Ę', 'E'],
    [packFontGenerateTail, 'ę', 'e'],
    [packFontGenerateAccent, 'Õ', 'O', '˜'],
    [packFontGenerateAccent, 'õ', 'o', '˜'],
    [packFontGenerateAccent, 'Ў', 'y', 'ˇ', true],
    [packFontGenerateAccent, 'ў', 'y', 'ˇ'],
    [packFontGenerateTail, 'Ç', 'C'],
    [packFontGenerateTail, 'ç', 'c'],
    [packFontSuperimpose, '∅', '○', '/'],
    [packFontSuperimpose, '≠', '=', '/'],
    [packFontSuperimpose, '≤', '<', '_'],
    [packFontCopy, '≥', '≤', -1],
    [packFontSuperimpose, '¥', 'Y', '='],
    [packFontSuperimpose, '€', 'C', '='],
    [packFontCombine, '‖', '|', '|', '', '', 'after'],
    // Three period combine
    [packFontCombineThree, '…', '.', '.', '.', 'after'],
    [packFontCombine, '«', '<', '<', '', '', 'after'],
    [packFontCopy, '»', '«', -1],

    [packFontGenerateTail, 'Ą', 'A', 'right'],
    [packFontGenerateTail, 'ą', 'a'],
    [packFontGenerateAccent, 'Ě', 'E', 'ˇ'],
    [packFontGenerateAccent, 'ě', 'e', 'ˇ'],
    [packFontGenerateAccent, 'Ť', 'T', 'ˇ'],
    [packFontGenerateTick, 'ť', 't'],
    [packFontGenerateAccent, 'Ğ', 'G', 'ˇ'],
    [packFontGenerateAccent, 'ğ', 'g', 'ˇ'],
    [packFontGenerateAccent, 'Č', 'C', 'ˇ'],
    [packFontGenerateAccent, 'č', 'c', 'ˇ'],
    [packFontCombine, '"', '\'', '\'', '', '', 'after'],
    [packFontCopy, '∈', 'Є'],
    [packFontErode, '☆', '★'],

    [packFontCopy, '⍈', '⍇', -1],
    [packFontCopy, '⍗', '⍐', +1, -1],
    [packFontCopy, '⬙', '⦸', -1],
    [packFontCombine, '①', '◉', '¹', '', 'center', 'center', bitXor],
    [packFontCombine, '②', '◉', '²', '', 'center', 'center', bitXor],
    [packFontCombine, '③', '◉', '³', '', 'center', 'center', bitXor],
    [packFontCombine, '④', '◉', '⁴', '', 'center', 'center', bitXor],
    [packFontCombine, '⑤', '◉', '⁵', '', 'center', 'center', bitXor],
    [packFontCombine, '⑥', '◉', '⁶', '', 'center', 'center', bitXor],
    [packFontCombine, '⑦', '◉', '⁷', '', 'center', 'center', bitXor],
    [packFontCombine, '⑧', '◉', '⁸', '', 'center', 'center', bitXor],
    [packFontCombine, '⑨', '◉', '⁹', '', 'center', 'center', bitXor],
    [packFontCombine, '⓪', '◉', '⁰', '', 'center', 'center', bitXor],
    [packFontCombine, '⊖', '◉', '⁻', '', 'center', 'center', bitXor],
    [packFontCombine, '⊕', '◉', '⁺', '', 'center', 'center', bitXor],

    [packFontCombineThree, 'Ⓡ', '■', '⒭', '◉', '', bitXor],

    [packFontCombine, 'ⓐ', '◉', 'ᵃ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓓ', '◉', 'ᵈ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓔ', '◉', 'ᵉ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓜ', '◉', 'ᵐ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓝ', '◉', 'ⁿ', '', 'center', 'center', bitXor],
    [packFontCombine, 'Ⓞ', '◉', 'ᵒ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓧ', '◉', 'ˣ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓨ', '◉', 'ʸ', '', 'center', 'center', bitXor],
    [packFontCombine, 'ⓩ', '◉', 'ᶻ', '', 'center', 'center', bitXor]]);

/** 
    Given an object, parameters, an xy() spacing, and a [binary as 0
    and 255 values] Uint8Array srcMask augmented with width and height
    fields, packs the font characters tightly inside the object and
    creates fields including $data and $bounds.

    Used by loadFont() in quadplay-load.js and by fontpack.html.
*/
function packFont(font, borderSize, shadowSize, baseline, char_size, spacing, srcMask, generateMissingCharacters = true, char_min_width = 0) {
    Object.assign(font, {spacing: spacing, $borderSize: borderSize, $shadowSize: shadowSize});

    // Maps characters to tight bounding boxes in the
    // srcMask. Elements that are .empty have no pixels within
    // them. Elements that are .generated had no pixels in the
    // original font sheet but were synthesized during load.
    const bounds = {};

    let [tightY1, tightY2, _charWidth] = computeAllFontCharacterBounds(srcMask, char_size, bounds);

    if (generateMissingCharacters) {
        // Do not generate accents if the font is small
        // because it might no accent is probably better.
        const recipes = (tightY2 - tightY1 + 1 >= 8) ? fontAccentRecipes.concat(fontRecipes) : fontRecipes;
        for (const [generator, ...args] of recipes) { generator(srcMask, bounds, ...args); }

        // See if the bounds must be recomputed
        if (Object.values(bounds).some(b => b.generated)) {
            [tightY1, tightY2, _charWidth] = computeAllFontCharacterBounds(srcMask, char_size, bounds);
        }
    }

    // Compute fixed-width number spacing
    const digitWidth = Math.max(0, ...[...'0123456789'].map(d => bounds[d].x2 - bounds[d].x1 + 1));
    
    // Compute line spacing
    // Use ascenders and descenders from these letters
    const measureBounds = [...'gjypqQ7zAIPlt'].map(c => bounds[c]);
    const baseY = b => Math.floor(b.y1 / char_size.y) * char_size.y;
    font.line_height = Math.max(...measureBounds.map(b => b.y2 - baseY(b))) - Math.min(...measureBounds.map(b => b.y1 - baseY(b))) + 1 + spacing.y;

    // Char width/height is the extent of each character's box in the
    // packed, padded image.  Allocate the final bitmap, including
    // padding for individual fonts.
    const charWidth = _charWidth + 2 * borderSize;
    const charHeight = (tightY2 - tightY1 + 1) + 2 * borderSize + shadowSize;
    Object.assign(font, {
        $charWidth: charWidth,
        $charHeight: charHeight,
        glyph_size: Object.freeze({
            x: charWidth  - 2 * borderSize,
            y: charHeight - 2 * borderSize - shadowSize}),
    
        // Baseline is the distance from the top of each box to the text
        // baseline.  Adjust the baseline for the new tight packing and
        // the border padding.
        $baseline: baseline - tightY1 + borderSize,

        // Have to save the font size for postMessage, which cannot preserve
        // extended properties on typed arrays.
        $size: {x: charWidth * FONT_COLS, y: charHeight * FONT_ROWS},
        $data: array2DUint8(charWidth * FONT_COLS, charHeight * FONT_ROWS),
        $bounds: {}});

    // Extract each character. Masks are 4x wider than character width to
    // handle the wide chars as well. These all store 0 or 255 values. They
    // are combined into a single bitmask at the end.
    const colorMask        = array2DUint8(charWidth * 4, charHeight),
          borderMask       = array2DUint8(charWidth * 4, charHeight),
          shadowMask       = array2DUint8(charWidth * 4, charHeight),
          shadowBorderMask = array2DUint8(charWidth * 4, charHeight);

    for (let charY = 0; charY < FONT_ROWS; ++charY) {
        const charScale = (charY < FONT_ROWS - 2) ? 1 : 4;
        for (let charX = 0; charX < FONT_COLS / charScale; ++charX) {
            // Reset
            for (const mask of [colorMask, borderMask, shadowMask, shadowBorderMask]) { array2DClear(mask, 0); }
            
            // +1 for the newline on each row.
            // Als take into account that the last two rows are short.
            const chr = fontChars[charX +
                                  Math.min(charY, FONT_ROWS - 2) * (FONT_COLS + 1) +
                                  Math.max(charY - (FONT_ROWS - 2), 0) * (FONT_COLS / 4 + 1)];
            console.assert(chr !== undefined, 'Undefined character at (' + charX + ', ' + charY + ')');
            
            if (chr !== ' ') {
                const srcBounds = bounds[chr];
                ////////////////////////////////////////////////////////////////
                // Extract the colorMask bits, offsetting appropriately
                console.assert(srcBounds.y2 - srcBounds.y1 + 1 <= colorMask.height);
                console.assert(srcBounds.x2 - srcBounds.x1 + 1 <= colorMask.width);
                console.assert(char_size.y * charY === Math.floor(srcBounds.y1 / char_size.y) * char_size.y);

                if (! srcBounds.empty) {
                    array2DSetRect(colorMask,
                                   srcBounds.x1 - srcBounds.x1 + borderSize,
                                   srcBounds.y1 - char_size.y * charY - tightY1 + borderSize,
                                   srcMask,
                                   srcBounds.x1, srcBounds.y1,
                                   srcBounds.x2 - srcBounds.x1 + 1,
                                   srcBounds.y2 - srcBounds.y1 + 1);
                }
                /*
                // For testing
                if (chr === '%') {
                    console.log(srcBounds);
                    console.log(colorMask);
                    array2DPrint(colorMask);
                }*/
                
                if (borderSize > 0) {
                    // Compute the borderMask from the colorMask 8-ring
                    makeBorderMask(colorMask, borderMask);
                }

                if (shadowSize > 0) {
                    // Compute the shadowMask from the colorMask
                    makeShadowMask(colorMask, shadowMask, shadowSize);

                    // Compute the shadowBorderMask from the colorMask
                    makeShadowMask(borderMask, shadowBorderMask, shadowSize);
                }
                
                ////////////////////////////////////////////////////////////////
                // Write to the packed bitmap
                console.assert(charHeight === colorMask.height);

                // For testing
                //if (chr === 'ⓥ') { console.log(font, _charWidth); array2DPrint(colorMask); }
                
                for (let srcY = 0; srcY < charHeight; ++srcY) {
                    //let tst = ''; // For testing
                    for (let srcX = 0; srcX < charWidth * charScale; ++srcX) {
                        // bits are: s+b | s | b | m
                        const mask = array2DGet(colorMask, srcX, srcY) ? 0x1 :
                              (array2DGet(borderMask, srcX, srcY) ? 0x2 : 0x0) |
                              (array2DGet(shadowMask, srcX, srcY) ? 0x4 : 0x0) |
                              (array2DGet(shadowBorderMask, srcX, srcY) ? 0x8 : 0x0);
                        
                        //if (chr === '∫') { tst += (mask < 10 ? '0' : '') + mask + ' '; } // For testing
                        array2DSet(font.$data, charWidth * charScale * charX + srcX, charHeight * charY + srcY, mask);
                    } // srcX

                    //if (chr === '∫') { console.log(tst); }  // For testing
                } // srcY
                //if (chr === '%') { console.log(font); array2DPrint(font.$data, _charWidth * charScale * charX, font.$charHeight * charY, _charWidth * charScale, font.$charHeight); }
                
                // Compute the bounds of this character as an absolute position on the final image
                const tileX = charWidth * charX * charScale, tileY = charHeight * charY, srcTileY = char_size.y * charY;

                // Enforce padding for fixed width characters
                const [pre, post] = fontPadding(chr, srcBounds.x2 - srcBounds.x1 + 1, Math.max(char_min_width, isDigit(chr) ? digitWidth : 0));

                font.$bounds[chr] = {
                    x1: tileX,
                    x2: tileX + srcBounds.x2 - srcBounds.x1 + 2 * borderSize,
                    y1: tileY + (srcBounds.y1 - srcTileY - tightY1),
                    y2: tileY + (srcBounds.y2 - srcTileY - tightY1) + borderSize * 2 + shadowSize,
                    pre: pre,
                    post: post,
                    yOffset: 0
                };


                /* debugging
                if (chr === 'ⓥ') {
                    const b = font.$bounds[chr];
                    console.log(font, b);
                    array2DPrint(font.$data, b.x1, b.y1, b.x2 - b.x1 + 1, b.y2 - b.y1 + 1, false, 1);
                }
                */

            } // char !== ' '
            
        } // charX
    } // charY
    
    // Make bounds for the space and tab characters based on whichever
    // is larger of several thin characters.
    font.$bounds[' '] = font.$bounds['\t'] = [...'il¹;[|'].map(c => font.$bounds[c]).reduce(
        (thickest, b) => (b.x2 - b.x1 > thickest.x2 - thickest.x1) ? b : thickest);
        
    // Compute subscript bounds
    const subscriptOffset = Math.floor(baseline + (bounds['⁰'].y1 - bounds['⁰'].y2) / 2);
    for (let i = 0; i < fontSubscriptChars.length; ++i) {
        font.$bounds[fontSubscriptChars[i]] = Object.freeze(Object.assign({}, font.$bounds[fontSuperscriptChars[i]], {yOffset: subscriptOffset}));
    }
}


/** Returns [pre, post], the padding that centers a character of
    width w in min_width */
function fontPadding(chr, w, min_width) {
    if (min_width <= 0) { return [0, 0]; }

    // If this is a digit, shift the pixels and x
    // bounds based on the mandatory fixed digit width
    // so that it is centered
    let post = Math.max(Math.ceil((min_width - w) / 2) | 0, 0) | 0;
    let pre = Math.max(min_width - w - post, 0) | 0;

    if ((chr === '1') && (post === pre + 1)) {
        // For the digit 1, if we have to round do so
        // to put the padding on the left. This makes
        // a leading digit of 1 print more nicely.
        --post; ++pre;
    }
    return [pre, post];
}


/** Returns 1-bit image data expressed as a Uint8 array of 0x00 and 0xff values */
function getBinaryImageData(image) {
    const imageData = getImageData(image);

    // Extract and copy
    const N = (imageData.data.length / 4) | 0;
    const pixelData = array2DUint8(image.width, image.height);
    for (let i = 0; i < N; ++i) {
        pixelData.data[i] = (imageData.data[i * 4] >= 128) ? 255 : 0;
    }
    
    return pixelData;
}


function array2DUint8(w, h) {
    console.assert(w > 0 && h > 0);
    return Object.seal({width:w, height:h, data:new Uint8Array(w * h)});
}

/** x, y, w, h are optional 
    
    showValue: boolean. Show the actual value
    mask: bitand with the value read before testing
*/
function array2DPrint(a, x, y, w, h, showValue, mask = 0xff) {
    function twoCharHex(v) {
        return (v < 16 ? '0' : '') + v.toString(16);
    }
    
    if (x !== undefined) {
        const tmp = array2DUint8(w, h);
        array2DSetRect(tmp, 0, 0, a, x, y, w, h);
        a = tmp;
    }
    
    const bar = new Array(a.width + 1).join('━━');
    let s = '  ┏' + bar + '┓\n';
    for (let y = 0; y < a.height; ++y) {
        if (y < 10) { s += ' ' + y; } else { s += y; }
        s += '┃';
        for (let x = 0; x < a.width; ++x) {
            const m = a.data[x + y * a.width];
            s += (m & mask) && (showValue ? twoCharHex(m) : '█▋') || '· ';
        }
        s += '┃\n';
    }
    s += '  ┗' + bar + '┛';
    console.log(s);
}


function array2DGet(a, x, y) {
    if ((x >= 0) && (x < a.width) && (y >= 0) && (y < a.height)) {
        return a.data[x + y * a.width];
    } else {
        return undefined;
    }
}


function array2DClear(a, value) {
    a.data.fill(value);
}

function bitOr(A, B) { return A | B; }
function bitXor(A, B) { return A ^ B; }

function array2DSet(a, x, y, v) {
    if ((x >= 0) && (x < a.width) && (y >= 0) && (y < a.height)) { a.data[x + y * a.width] = v; }
}

/** Blit, optionally performing operation */
function array2DSetRect(dst,
                        dstX1,
                        dstY1,
                        src,
                        srcX1,
                        srcY1,
                        width,
                        height,
                        operation) {

    for (let y = 0; y < height; ++y) {
        const srcY = srcY1 + y, dstY = dstY1 + y;
        for (let x = 0; x < width; ++x) {
            const srcX = srcX1 + x, dstX = dstX1 + x;
            const s = array2DGet(src, srcX, srcY);
            let d;
            if (operation) {
                d = operation(array2DGet(dst, dstX, dstY), s);
            } else {
                d = s;
            }
            array2DSet(dst, dstX, dstY, d);
        } // x
    } // y
}


/** Set every value to a[x, y] = fcn(x, y) */
function array2DMapSet(a, fcn) {
    for (let y = 0; y < a.height; ++y) {
        for (let x = 0; x < a.width; ++x) {
            a.data[x + y * a.width] = fcn(x, y);
        }
    }
}


// Set each pixel of dstMask that is empty in srcMask and has a srcMask
// pixel at most shadowSize above it
function makeShadowMask(srcMask, dstMask, shadowSize) {
    array2DMapSet(dstMask, function(x, y) {
        if (array2DGet(srcMask, x, y)) { return 0; }
        for (let s = 1; s <= shadowSize; ++s) {if (array2DGet(srcMask, x, y - s)) {return 255;}}
        return 0;
    });
}


// Set the dstMask from the srcMask 8-ring
function makeBorderMask(srcMask, dstMask) {
    array2DMapSet(dstMask, function(x, y) {
        return (! array2DGet(srcMask, x, y) &&
                (array2DGet(srcMask, x - 1, y - 1) || array2DGet(srcMask, x, y - 1) || array2DGet(srcMask, x + 1, y - 1) ||
                 array2DGet(srcMask, x - 1, y) || array2DGet(srcMask, x + 1, y) ||
                 array2DGet(srcMask, x - 1, y + 1) || array2DGet(srcMask, x, y + 1) || array2DGet(srcMask, x + 1, y + 1))); });
}
