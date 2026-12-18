import React from 'react';

// Each bit marks a wide element in a Code 39 symbol, starting with a bar.
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
const patterns = [
  0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064,
  0x109, 0x049, 0x148, 0x019, 0x118, 0x058, 0x00d, 0x10c, 0x04c, 0x01c,
  0x103, 0x043, 0x142, 0x013, 0x112, 0x052, 0x007, 0x106, 0x046, 0x016,
  0x181, 0x0c1, 0x1c0, 0x091, 0x190, 0x0d0, 0x085, 0x184, 0x0c4, 0x0a8,
  0x0a2, 0x08a, 0x02a,
];
const startStopPattern = 0x094;

export default function ReportBarcode({ reportNumber }) {
  const value = String(reportNumber ?? '').trim().toUpperCase();
  const symbols = Array.from(value, (character) => patterns[alphabet.indexOf(character)]);
  if (!symbols.length || symbols.includes(undefined)) return null;

  const elements = [startStopPattern, ...symbols, startStopPattern].flatMap((pattern) => [
    ...Array.from({ length: 9 }, (_, index) => (pattern & (1 << (8 - index))) ? 2 : 1),
    1,
  ]);

  let x = 10;
  const bars = elements.map((width, index) => {
    const left = x;
    x += width;
    return index % 2 ? null : <rect key={index} x={left} width={width} height="26" />;
  });
  return (
    <div className="lab-code">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${x + 10} 26`}
        width="100%" height="26" preserveAspectRatio="none" fill="black" aria-hidden="true">
        {bars}
      </svg>
      {value}
    </div>
  );
}
