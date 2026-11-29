'use client';

import { DELIVERY_PROVINCES, MAX_STEMS_PER_BOUQUET } from '@bloom-builder/shared';
import { Dices } from 'lucide-react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { preload } from 'react-dom';
import { type CSSProperties, useEffect, useState, useSyncExternalStore } from 'react';
import { isWebGLAvailable } from '@/components/builder/scene/webgl';
import { StartArrangingLink } from '@/components/shop/StartArrangingLink';
import { Button, buttonClasses } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import {
  HERO_KEYS,
  HERO_WIDE_STILL,
  type HeroKey,
  heroStillUrl,
  heroWideStillUrl,
  nextHeroKey,
} from '@/lib/hero/bouquets';
import { heroCaptionScript, heroChoiceScript, shuffleHero, useHeroChoice } from '@/lib/hero/choice';
import { HERO_CLOUD_RIGHT } from '@/lib/hero/silhouette';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/lib/use-media-query';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { HeroArrow } from './HeroArrow';

// three.js is heavy: its own chunk, fetched only after the visitor's first interaction (below).
const HeroScene = dynamic(() => import('@/components/builder/scene/HeroScene'), {
  ssr: false,
  loading: () => null,
});

const STILL_ID = 'hero-still';
/** The two-column hero, its wide still and the curly arrow (DESIGN.md §9; Tailwind `lg`). */
const DESKTOP_QUERY = '(min-width: 1024px)';
/** A WebGL context lost for good gets a new canvas this many times at most (context-loss.tsx). */
const MAX_SCENE_REMOUNTS = 3;
const CAPTION_ID = 'hero-caption';
const subscribeNever = () => () => {};
/** The first interaction that wakes the scene (M4.3); a press on the bouquet loads it at once. */
const WAKE_EVENTS = ['pointermove', 'scroll', 'touchstart', 'keydown', 'wheel'] as const;
/** After a wake-up event, wait for a quiet moment (at most this long) before the heavy parse. */
const WAKE_IDLE_TIMEOUT_MS = 1200;

/**
 * Loads the 3D scene after the visitor's first interaction (M4.3): a pointer move, a scroll, a
 * touch, a key, or a press on the bouquet (that one loads it straight away). Until then the page
 * is the still picture only, so nothing heavy runs while it loads. A wake-up from moving or
 * scrolling waits for an idle moment, so the parse does not land in the middle of the gesture.
 * Never when the browser cannot draw it (no WebGL) or asked to save data: the still stays then.
 */
function useLoadSceneOnInteraction(stage: HTMLElement | null): boolean {
  const [load, setLoad] = useState(false);
  useEffect(() => {
    if (!stage) return;
    const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    const options = { capture: true, passive: true } as const;
    let idle = 0;
    let done = false;
    const stop = () => {
      for (const type of WAKE_EVENTS) window.removeEventListener(type, wake, options);
      stage.removeEventListener('pointerdown', go, options);
    };
    // The WebGL probe creates a context (slow on some phones): only when it is time to load.
    function go() {
      if (done) return;
      done = true;
      stop();
      if (isWebGLAvailable()) setLoad(true);
    }
    function wake() {
      if (done || idle) return;
      for (const type of WAKE_EVENTS) window.removeEventListener(type, wake, options);
      if ('requestIdleCallback' in window) {
        idle = requestIdleCallback(go, { timeout: WAKE_IDLE_TIMEOUT_MS });
      } else {
        go();
      }
    }
    for (const type of WAKE_EVENTS) window.addEventListener(type, wake, options);
    stage.addEventListener('pointerdown', go, options);
    return () => {
      stop();
      if (idle) cancelIdleCallback(idle);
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
 * still first, the live 3D scene after the first interaction (M4.3), cross-faded in over it — the
 * title, a big "start arranging"
 * button, "continue from this bouquet" (opens it in the builder), shuffle, and the rules as chips.
 */
export function Hero({ initial }: { initial: HeroKey }) {
  const t = useTranslations('Home');
  const tProvince = useTranslations('Province');
  const key = useHeroChoice(initial);
  const reducedMotion = useReducedMotion();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [section, setSection] = useState<HTMLElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [continueLink, setContinueLink] = useState<HTMLAnchorElement | null>(null);
  // A lost WebGL context the browser does not give back: the still shows again under a new canvas.
  const [sceneGeneration, setSceneGeneration] = useState(0);
  const load = useLoadSceneOnInteraction(stage);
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

  // In <head>, ahead of the stylesheets: the still is the largest paint, and the inline scripts in
  // <body> (they wait for the stylesheets) must not hold up finding it.
  preload(heroStillUrl(initial), {
    as: 'image',
    fetchPriority: 'high',
    media: `not all and ${DESKTOP_QUERY}`,
  });
  preload(heroWideStillUrl(initial), { as: 'image', fetchPriority: 'high', media: DESKTOP_QUERY });

  const name = t(`bouquets.${key}`);
  const provinces = DELIVERY_PROVINCES.map((p) => tProvince(p)).join('/');

  function shuffle() {
    const next = nextHeroKey(key);
    shuffleHero(key);
    setAnnouncement(t('shuffled', { name: t(`bouquets.${next}`) }));
  }

  return (
    // The whole start screen fits the first screen without scrolling, in Thai and English, on
    // phones and laptops (M4.4): the section is the viewport under the site header (64 / 72px),
    // the text keeps its size and the bouquet takes what is left — a square as big as the
    // remaining height and width allow (container query units), at most 400 / 460px.
    // Desktop (≥ 1024px, #11, DESIGN.md §9): the header's width and edges, two columns — the text
    // on the left, centred top to bottom, taking all the room the bouquet leaves; the bouquet on
    // the right as tall as the hero (at most 760px), its cloud's right edge on the content's right
    // edge (under the header's last button), its caption under it. The stage is a 3:4 frame
    // centred on the bouquet, so its empty right part runs past the content edge (clipped; only
    // the page colour is there) and the column holds what is left of it.
    <section
      ref={setSection}
      style={{ '--hero-cloud': HERO_CLOUD_RIGHT } as CSSProperties}
      className={cn(
        'relative mx-auto flex h-[max(560px,calc(100svh-4rem))] w-full max-w-3xl flex-col items-center px-4 pt-1 pb-4 text-center md:h-[max(600px,calc(100svh-72px))] md:px-6 md:pt-4 md:pb-6',
        "lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_calc((0.375+var(--hero-cloud))*var(--hero-stage-h))] lg:grid-rows-[1fr_auto_auto_auto_auto_1.5fr] lg:items-start lg:gap-x-8 lg:overflow-x-clip lg:px-11 lg:text-left lg:[--hero-stage-h:min(calc(max(600px,100svh-72px)-80px),760px)] lg:[grid-template-areas:'._stage'_'title_stage'_'lead_stage'_'cta_stage'_'rules_stage'_'._stage'] xl:gap-x-11 xl:px-11",
      )}
    >
      {/* Thai has no spaces between words: the title breaks only between its two phrases. The
          size follows the width and the height of the screen (28px on phones, up to 44px). On
          desktop it follows the text column (a container), up to 48px (DESIGN.md §9 landing
          h1): the longer Thai phrase is about 11.5em wide, so it always fits and never runs
          under the scene. */}
      <div className="contents lg:block lg:@container lg:[grid-area:title]">
        <h1
          data-hero-text
          className="text-[clamp(26px,min(2.6vw+16px,5.2vh),44px)] leading-[1.3] font-medium text-balance text-ink lg:text-[clamp(30px,min(8.6cqw,6.2vh),48px)]"
        >
          {t.rich('title', {
            nb: (chunk) => <span className="whitespace-nowrap">{chunk}</span>,
          })}
        </h1>
      </div>
      <p
        data-hero-text
        className="mt-2 max-w-md text-[15px] text-pretty text-muted md:text-lg lg:mt-4 lg:[grid-area:lead]"
      >
        {t('lead')}
      </p>

      {/* The bouquet on its cloud: the focal point, in the space the text leaves (the right column
          on desktop; `contents` keeps phones and tablets laid out exactly as before). */}
      <div className="contents lg:flex lg:h-full lg:min-h-0 lg:w-full lg:flex-col lg:items-end lg:justify-center lg:[grid-area:stage]">
        <div className="mt-1 flex min-h-[200px] w-full flex-1 items-center justify-center @container-[size] lg:h-(--hero-stage-h) lg:flex-none lg:justify-end">
          <div
            ref={setStage}
            role="img"
            aria-label={t('sceneLabel', { name })}
            data-hero-scene={ready ? 'ready' : 'still'}
            // Desktop: 3:4, as tall as the hero allows — the camera fits the bouquet to the height
            // (from 0.714 wide), so it stands whole — moved right until the cloud's right edge is
            // on the column's (and the content's) right edge.
            className="relative aspect-square w-[min(100cqw,100cqh,400px)] md:w-[min(100cqw,100cqh,460px)] lg:mr-[calc((var(--hero-cloud)-0.375)*var(--hero-stage-h))] lg:aspect-auto lg:h-full lg:w-[calc(0.75*var(--hero-stage-h))] lg:shrink-0"
          >
            <picture>
              {/* Desktop: a 3:2 still, centred and cut to the frame (its sides are transparent). */}
              <source
                media={DESKTOP_QUERY}
                srcSet={heroWideStillUrl(key)}
                width={HERO_WIDE_STILL.width}
                height={HERO_WIDE_STILL.height}
                suppressHydrationWarning
              />
              {/* A plain <img>: the inline script below may repoint it before the first paint, so
                  next/image (and its srcset) does not fit. */}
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
                // Stays under the scene: the canvas is opaque (the page colour), so the cross-fade only
                // fades the scene in over the same picture and the page never shows through.
                className="absolute inset-0 size-full object-cover select-none"
              />
            </picture>
            {!hydrated && (
              <script
                // Picks this visit's bouquet before the first paint (lib/hero/choice.ts).
                dangerouslySetInnerHTML={{ __html: heroChoiceScript(STILL_ID) }}
              />
            )}
            {load && sceneGeneration <= MAX_SCENE_REMOUNTS && (
              <div
                aria-hidden
                // The scene opens on the still's view (same camera, front, not turning yet), so the
                // fade has nothing to jump; it starts turning once it is up.
                className={cn(
                  'absolute inset-0 transition-opacity duration-500 ease-out will-change-[opacity] motion-reduce:transition-none',
                  ready ? 'opacity-100' : 'opacity-0',
                )}
              >
                <HeroScene
                  key={sceneGeneration}
                  bouquetKey={key}
                  label={t('sceneLabel', { name })}
                  active={active && ready}
                  reducedMotion={reducedMotion}
                  mode={phone ? 'compact' : 'desktop'}
                  onReady={() => setReady(true)}
                  onContextLost={() => {
                    setReady(false);
                    setSceneGeneration((n) => n + 1);
                  }}
                />
              </div>
            )}
          </div>
        </div>
        {/* Desktop: centred under the bouquet (its right edge half its width past the bouquet's
            middle). */}
        <div className="-mt-2 flex min-h-11 items-center gap-2 lg:mr-[calc(var(--hero-cloud)*var(--hero-stage-h))] lg:translate-x-1/2 lg:whitespace-nowrap">
          <span id={CAPTION_ID} suppressHydrationWarning className="text-sm text-muted">
            {t('sample', { name })}
          </span>
          {!hydrated && (
            <script
              dangerouslySetInnerHTML={{
                __html: heroCaptionScript(
                  CAPTION_ID,
                  Object.fromEntries(
                    HERO_KEYS.map((k) => [k, t('sample', { name: t(`bouquets.${k}`) })]),
                  ) as Record<HeroKey, string>,
                ),
              }}
            />
          )}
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
      </div>

      <div
        data-hero-text
        className="mt-3 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center lg:mt-8 lg:flex-wrap lg:[grid-area:cta]"
      >
        <StartArrangingLink
          href={routes.builder}
          className={buttonClasses({ size: 'lg', className: 'lg:whitespace-nowrap' })}
        >
          {t('cta')}
        </StartArrangingLink>
        <StartArrangingLink
          ref={setContinueLink}
          href={`${routes.builder}?hero=${key}`}
          className={buttonClasses({
            variant: 'secondary',
            size: 'lg',
            className: 'px-8 lg:whitespace-nowrap',
          })}
        >
          {t('continue')}
        </StartArrangingLink>
      </div>

      <ul
        data-hero-text
        aria-label={t('rulesLabel')}
        className="mt-5 flex flex-wrap justify-center gap-2 lg:mt-8 lg:justify-start lg:[grid-area:rules]"
      >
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

      {desktop && <HeroArrow container={section} from={continueLink} to={stage} />}
    </section>
  );
}
