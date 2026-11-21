'use client';

import { DELIVERY_PROVINCES, MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { Dices } from 'lucide-react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isWebGLAvailable } from '@/components/builder/scene/webgl';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { type HeroKey, heroStillUrl, nextHeroKey } from '@/lib/hero/bouquets';
import { heroChoiceScript, shuffleHero, useHeroChoice } from '@/lib/hero/choice';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/lib/use-media-query';
import { useReducedMotion } from '@/lib/use-reduced-motion';

// three.js is heavy: its own chunk, fetched only once the page is idle (below).
const HeroScene = dynamic(() => import('@/components/builder/scene/HeroScene'), {
  ssr: false,
  loading: () => null,
});

const STILL_ID = 'hero-still';
/**
 * How long the page stays idle after loading before the scene is fetched. three.js is a long
 * parse on a phone (over a second on a mid-range one): it must land well after start-up, when
 * nobody is waiting on the page — the still (the same picture) covers the wait.
 */
const QUIET_MS = 4000;
const subscribeNever = () => () => {};

/**
 * Loads the 3D scene once the page has loaded and stayed idle for QUIET_MS, or straight away when
 * the visitor presses on the bouquet (to turn it). Never when the browser cannot draw it (no
 * WebGL) or asked to save data: the still stays then.
 */
function useLoadSceneWhenIdle(stage: HTMLElement | null): boolean {
  const [load, setLoad] = useState(false);
  useEffect(() => {
    if (!stage) return;
    const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let idle = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The WebGL probe creates a context (slow on some phones): only when it is time to load.
    const go = () => {
      if (isWebGLAvailable()) setLoad(true);
    };
    const schedule = () => {
      const quiet = () => {
        timer = setTimeout(go, QUIET_MS);
      };
      if ('requestIdleCallback' in window) idle = requestIdleCallback(quiet, { timeout: 5000 });
      else timer = setTimeout(quiet, 1500);
    };
    stage.addEventListener('pointerdown', go, { once: true, passive: true });
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      stage.removeEventListener('pointerdown', go);
      window.removeEventListener('load', schedule);
      if (idle) cancelIdleCallback(idle);
      if (timer) clearTimeout(timer);
    };
  }, [stage]);
  return load;
}

/** On screen (IntersectionObserver) and the tab is open: the scene may turn by itself. */
function useActive(el: HTMLElement | null): boolean {
  const [onScreen, setOnScreen] = useState(false);
  const [tabOpen, setTabOpen] = useState(true);
  useEffect(() => {
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(!!entry?.isIntersecting), {
      threshold: 0.15,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  useEffect(() => {
    const update = () => setTabOpen(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return onScreen && tabOpen;
}

/**
 * Home hero as a game's start screen (M4.2): a curated bouquet on the cloud in the middle — a
 * still first, the live 3D scene once the page is idle — the title, a big "start arranging"
 * button, "continue from this bouquet" (opens it in the builder), shuffle, and the rules as chips.
 */
export function Hero({ initial }: { initial: HeroKey }) {
  const t = useTranslations('Home');
  const tProvince = useTranslations('Province');
  const key = useHeroChoice(initial);
  const reducedMotion = useReducedMotion();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const load = useLoadSceneWhenIdle(stage);
  const [ready, setReady] = useState(false);
  const active = useActive(stage);
  // The inline script only matters in the server-rendered page; after hydration (and on client
  // navigations) it is left out, so React never renders a <script> on the client.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const [announcement, setAnnouncement] = useState('');

  const name = t(`bouquets.${key}`);
  const provinces = DELIVERY_PROVINCES.map((p) => tProvince(p)).join('/');

  function shuffle() {
    const next = nextHeroKey(key);
    shuffleHero(key);
    setAnnouncement(t('shuffled', { name: t(`bouquets.${next}`) }));
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-1 pb-14 text-center md:px-6 md:pt-4">
      {/* Thai has no spaces between words: the title breaks only between its two phrases. */}
      <h1 className="text-[28px] leading-[1.3] font-medium text-balance text-ink md:text-[44px]">
        {t.rich('title', {
          nb: (chunk) => <span className="whitespace-nowrap">{chunk}</span>,
        })}
      </h1>
      <p className="mt-2 max-w-md text-[15px] text-muted md:text-lg">{t('lead')}</p>

      {/* The bouquet on its cloud: the focal point. */}
      <div
        ref={setStage}
        role="img"
        aria-label={t('sceneLabel', { name })}
        data-hero-scene={ready ? 'ready' : 'still'}
        className="relative mt-1 aspect-square w-full max-w-[400px] md:max-w-[460px] lg:max-w-[520px]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- the inline script below may
            repoint it before the first paint, so next/image (and its srcset) does not fit */}
        <img
          id={STILL_ID}
          src={heroStillUrl(key)}
          data-hero={initial}
          alt=""
          aria-hidden
          width={720}
          height={720}
          fetchPriority="high"
          suppressHydrationWarning
          className={cn(
            'absolute inset-0 size-full select-none transition-opacity duration-300 motion-reduce:transition-none',
            ready && 'opacity-0',
          )}
        />
        {!hydrated && (
          <script
            // Picks this visit's bouquet before the first paint (lib/hero/choice.ts).
            dangerouslySetInnerHTML={{ __html: heroChoiceScript(STILL_ID) }}
          />
        )}
        {load && (
          <div
            aria-hidden
            className={cn(
              'absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none',
              ready ? 'opacity-100' : 'opacity-0',
            )}
          >
            <HeroScene
              bouquetKey={key}
              label={t('sceneLabel', { name })}
              active={active}
              reducedMotion={reducedMotion}
              mode={phone ? 'compact' : 'desktop'}
              onReady={() => setReady(true)}
            />
          </div>
        )}
      </div>

      {/* Which bouquet this is, and shuffle. */}
      <div className="-mt-2 flex min-h-11 items-center gap-2">
        <span className="text-sm text-muted">{t('sample', { name })}</span>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2 px-3"
          icon={<Dices aria-hidden strokeWidth={1.8} className="size-[18px]" />}
          onClick={shuffle}
        >
          {t('shuffle')}
        </Button>
        <span className="sr-only" aria-live="polite">
          {announcement}
        </span>
      </div>

      <div className="mt-3 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
        <Link href={routes.builder} className={buttonClasses({ size: 'lg' })}>
          {t('cta')}
        </Link>
        <Link
          href={`${routes.builder}?hero=${key}`}
          className={buttonClasses({ variant: 'secondary', size: 'lg', className: 'px-8' })}
        >
          {t('continue')}
        </Link>
      </div>

      <ul aria-label={t('rulesLabel')} className="mt-5 flex flex-wrap justify-center gap-2">
        {[
          t('rules.stems', { max: MAX_STEMS_PER_BOUQUET }),
          t('rules.wrap'),
          t('rules.delivery', { provinces }),
        ].map((rule) => (
          <li key={rule} className="rounded-full bg-cloud-2 px-3 py-1.5 text-[13px] text-muted">
            {rule}
          </li>
        ))}
      </ul>
    </section>
  );
}
