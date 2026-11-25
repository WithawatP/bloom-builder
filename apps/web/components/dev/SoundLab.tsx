'use client';

// /dev/sounds (development only — page.dev.tsx is not a page in production builds, see
// next.config.ts): listen to every sound effect variant, compare their levels, and try one in the
// whole shop on this browser. Plays through the real engine (lib/sound/engine.ts) and its output
// (30% → limiter → +3 dB, about 42% overall). Not translated and not linked from any menu, on purpose.
import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { burstPetals } from '@/lib/motion/petals';
import {
  activeVariant,
  DEFAULT_VARIANT,
  MASTER_VOLUME,
  MAX_VOICES,
  OUTPUT_GAIN_DB,
  previewSound,
  renderMix,
  renderSound,
  setVariantOverride,
  SOUND_VARIANTS,
  type SoundName,
} from '@/lib/sound/engine';
import { type Loudness, MEASURE_SAMPLE_RATE, measureLoudness } from '@/lib/sound/measure';

const SOUNDS: { name: SoundName; title: string; use: string }[] = [
  {
    name: 'pop',
    title: 'เสียงคลิกปุ่ม (pop)',
    use: 'ปุ่ม ลิงก์ ชิป แท็บ ทุกตัวในฝั่งร้าน (ยาวไม่เกิน ~120ms)',
  },
  {
    name: 'chime',
    title: 'เสียงเลือกดอก (chime)',
    use: 'เลือกดอก ลากดอกลงช่อ ย้าย/สลับดอก และบันทึก Preset สำเร็จ',
  },
  {
    name: 'celebrate',
    title: 'เสียงฉลอง (celebrate)',
    use: 'กดเริ่มจัดช่อ สั่งซื้อสำเร็จ ชำระเงินสำเร็จ (0.6–1.2 วินาที)',
  },
];

const DESCRIPTIONS: Record<string, string> = {
  'pop/bubble': 'ฟองสบู่ — เสียงสูงที่ pitch ไล่ขึ้น 500 → 1150 Hz ใน 60ms กลม ๆ เบา ๆ',
  'pop/glass': 'ติ๊งแก้ว — E6 ใส ๆ + เสียงระฆังจาง ๆ ที่หายทันที',
  'pop/marimba': 'มาริมบา — G5 + เสียงไม้ตอนตี ใสแบบป๊อบ',
  'pop/soft-pop': 'ป๊อบเดิม (M5.4 รอบแรก) — sine ตก 620 → 230 Hz ทุ้มนุ่ม เก็บไว้เทียบ',
  'chime/c6-g6': 'C6 → G6 สองโน้ตใสขึ้น (เสียงเลือกดอกที่ใช้อยู่)',
  'celebrate/sparkle-arpeggio': 'อาร์เปจโจ C เมเจอร์ขึ้น 4 โน้ต (C5 E5 G5 C6) + ประกายวิบวับ 6 ครั้ง',
  'celebrate/music-box': 'กล่องดนตรี G เมเจอร์ 4 โน้ต (G5 B5 D6 G6) + โน้ตบนสุดซ้ำเบา ๆ',
  'celebrate/harp-bloom': 'ฮาร์ปไล่ขึ้น 6 โน้ต (F pentatonic) แล้วคอร์ด F เมเจอร์บานนุ่ม ๆ + ประกาย 2 ครั้ง',
};

const variantsOf = (name: SoundName) => Object.keys(SOUND_VARIANTS[name]);
const fmt = (n: number) => n.toFixed(1);
const percent = Math.round(MASTER_VOLUME * 100);

export function SoundLab() {
  // What this browser plays (the default unless picked here); read after mount (localStorage).
  const [active, setActive] = useState<Record<SoundName, string>>(DEFAULT_VARIANT);
  const [levels, setLevels] = useState<Record<string, Loudness>>({});
  // The loudest the shop can get: MAX_VOICES of the loudest default sounds at once.
  const [worst, setWorst] = useState<Loudness | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is client-only
    setActive({
      pop: activeVariant('pop'),
      chime: activeVariant('chime'),
      celebrate: activeVariant('celebrate'),
    });
    let cancelled = false;
    void (async () => {
      const measured: Record<string, Loudness> = {};
      for (const { name } of SOUNDS) {
        for (const variant of variantsOf(name)) {
          const buffer = await renderSound(name, variant, 1.6, MEASURE_SAMPLE_RATE);
          measured[`${name}/${variant}`] = measureLoudness(buffer.getChannelData(0));
        }
      }
      const mix = await renderMix(
        Array.from({ length: MAX_VOICES }, (_, i) => ({
          name: 'celebrate' as const,
          variant: DEFAULT_VARIANT.celebrate,
          at: i * 0.05,
        })),
        2,
        MEASURE_SAMPLE_RATE,
      );
      if (cancelled) return;
      setLevels(measured);
      setWorst(measureLoudness(mix.getChannelData(0)));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const choose = (name: SoundName, variant: string) => {
    setVariantOverride(name, variant === DEFAULT_VARIANT[name] ? null : variant);
    setActive((current) => ({ ...current, [name]: variant }));
    previewSound(name, variant);
  };

  return (
    <main
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8"
      data-testid="sound-lab"
    >
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-medium text-ink">ห้องทดลองเสียง</h1>
        <p className="text-sm text-muted">
          เฉพาะ development · เล่นผ่าน engine จริง (30% → limiter → +{OUTPUT_GAIN_DB} dB รวมราว{' '}
          {percent}%) · ปุ่มฟังเล่นแม้ปิดเสียงไว้ · &ldquo;ใช้ตัวนี้&rdquo; เปลี่ยนเสียงทั้งร้านเฉพาะเบราว์เซอร์นี้
          (localStorage) · ค่าเริ่มต้นของทุกคนอยู่ที่ <code>DEFAULT_VARIANT</code> ใน{' '}
          <code>lib/sound/engine.ts</code> (แก้ค่าเดียวต่อเสียง)
        </p>
        <p className="text-xs text-muted">
          ความดัง = K-weighted RMS ช่วงที่เสียงยังดัง (แบบ LUFS) · peak = dBFS ที่ลำโพง (หลัง limiter และ +
          {OUTPUT_GAIN_DB} dB)
        </p>
        <p
          className="text-xs text-muted"
          data-testid="sound-worst-case"
          data-peak={worst ? fmt(worst.peakDb) : undefined}
        >
          กรณีดังสุด ({MAX_VOICES} เสียงฉลองซ้อนกัน):{' '}
          {worst ? `peak ${fmt(worst.peakDb)} dBFS (ต้องต่ำกว่า 0 = ไม่แตก)` : 'กำลังวัด…'}
        </p>
      </header>

      {SOUNDS.map(({ name, title, use }) => {
        const variants = variantsOf(name);
        const next =
          variants[(variants.indexOf(active[name]) + 1) % variants.length] ?? active[name];
        return (
          <section
            key={name}
            className="flex flex-col gap-3 rounded-card bg-cloud p-4 float-sm"
            data-testid={`sound-${name}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-medium text-ink">{title}</h2>
                <p className="text-sm text-muted">{use}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => previewSound(name, active[name])}
                >
                  ฟังตัวที่ใช้อยู่
                </Button>
                {name === 'celebrate' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      previewSound(name, active[name]);
                      burstPetals();
                    }}
                  >
                    ลองพร้อมกลีบ
                  </Button>
                )}
                {variants.length > 1 && (
                  <Button size="sm" variant="secondary" onClick={() => choose(name, next)}>
                    สลับเป็น {next}
                  </Button>
                )}
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {variants.map((variant) => {
                const key = `${name}/${variant}`;
                const level = levels[key];
                const isDefault = DEFAULT_VARIANT[name] === variant;
                const isActive = active[name] === variant;
                return (
                  <li
                    key={variant}
                    data-testid={`variant-${name}-${variant}`}
                    data-active={isActive}
                    data-default={isDefault}
                    data-loudness={level ? fmt(level.loudnessDb) : undefined}
                    data-peak={level ? fmt(level.peakDb) : undefined}
                    data-length-ms={level ? Math.round(level.lengthMs) : undefined}
                    className={cn(
                      'flex flex-wrap items-center gap-3 rounded-card p-3',
                      isActive ? 'bg-background' : 'bg-cloud',
                    )}
                  >
                    <Button
                      size="sm"
                      aria-label={`ฟัง ${variant}`}
                      icon={<Play aria-hidden strokeWidth={1.8} className="size-4" />}
                      onClick={() => previewSound(name, variant)}
                    >
                      ฟัง
                    </Button>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium text-ink">
                        {variant}
                        {isDefault && <span className="ml-2 text-xs text-muted">ค่าเริ่มต้น</span>}
                        {isActive && <span className="ml-2 text-xs text-ink">● ใช้อยู่</span>}
                      </span>
                      <span className="text-sm text-muted">{DESCRIPTIONS[key]}</span>
                      <span className="text-xs text-muted">
                        {level
                          ? `ดัง ${fmt(level.loudnessDb)} dB · peak ${fmt(level.peakDb)} dBFS · ยาว ${Math.round(level.lengthMs)} ms`
                          : 'กำลังวัด…'}
                      </span>
                    </div>
                    {variants.length > 1 && (
                      <Button
                        size="sm"
                        variant={isActive ? 'ghost' : 'secondary'}
                        disabled={isActive}
                        onClick={() => choose(name, variant)}
                      >
                        ใช้ตัวนี้
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
