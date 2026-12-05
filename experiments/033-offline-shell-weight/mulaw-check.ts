/**
 * G.711 µ-law round trip, checked against the arithmetic by encoding and
 * decoding a full-scale ramp before it is applied to any clip. The first pass
 * got the decoder wrong and returned a negative SNR, so the codec is measured
 * on its own here rather than trusted.
 *
 * µ-law is the 8-bit shape telephony uses: logarithmic, so quiet parts of a
 * word keep resolution that linear 8-bit throws away. Same bytes as linear 8-bit.
 */

const BIAS = 0x84;
const CLIP = 32635;

/** Encodes one 16-bit sample to a µ-law byte. */
function encode(sample: number) {
  const sign = sample < 0 ? 0x80 : 0;
  let magnitude = Math.min(Math.abs(sample), CLIP) + BIAS;
  let exponent = 7;
  for (let mask = 0x4000; exponent > 0 && (magnitude & mask) === 0; mask >>= 1)
    exponent--;
  const mantissa = (magnitude >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** Decodes one µ-law byte back to a 16-bit sample. */
function decode(byte: number) {
  const value = ~byte & 0xff;
  let magnitude = ((value & 0x0f) << 3) + BIAS;
  magnitude <<= (value & 0x70) >> 4;
  return value & 0x80 ? BIAS - magnitude : magnitude - BIAS;
}

let worst = 0;
let sum = 0;
let count = 0;
for (let sample = -32768; sample <= 32767; sample += 7) {
  const back = decode(encode(sample));
  const error = Math.abs(back - sample);
  worst = Math.max(worst, error);
  sum += error * error;
  count++;
}
console.log(
  `ramp: ${count} samples, worst error ${worst} LSB, rms ${Math.sqrt(sum / count).toFixed(1)} LSB`,
);
console.log(
  `  -32768 -> ${decode(encode(-32768))}, 0 -> ${decode(encode(0))}, 32767 -> ${decode(encode(32767))}`,
);
console.log(
  `  mid-scale 1000 -> ${decode(encode(1000))}, -1000 -> ${decode(encode(-1000))}`,
);

/** Signal-to-noise ratio of the codec over a ramp, in dB. */
let signal = 0;
let noise = 0;
for (let sample = -32000; sample <= 32000; sample++) {
  const back = decode(encode(sample));
  signal += sample * sample;
  noise += (sample - back) ** 2;
}
console.log(`  ramp SNR: ${(10 * Math.log10(signal / noise)).toFixed(1)} dB`);
