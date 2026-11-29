import { Injectable, effect, signal } from '@angular/core';

export type InteractionEffect =
  | 'cardLift'
  | 'magneticPointer'
  | 'glassReflection'
  | 'layeredElevation'
  | 'sidebarIndicator'
  | 'iconMovement'
  | 'buttonFeedback'
  | 'pageTransitions'
  | 'staggeredEntrance'
  | 'chartAnimations'
  | 'progressAnimations';

export const INTERACTION_EFFECTS: { id: InteractionEffect; label: string; description: string }[] = [
  { id: 'cardLift', label: 'Card lift and scale', description: 'Gently raise and scale cards on hover.' },
  { id: 'magneticPointer', label: 'Magnetic pointer response', description: 'Let cards subtly follow the pointer position.' },
  { id: 'glassReflection', label: 'Glass reflection sweep', description: 'Show a soft light sweep across glass surfaces.' },
  { id: 'layeredElevation', label: 'Layered card elevation', description: 'Animate layered shadows and hover depth.' },
  { id: 'sidebarIndicator', label: 'Sidebar active indicator', description: 'Animate the active navigation rail.' },
  { id: 'iconMovement', label: 'Navigation icon movement', description: 'Move and scale navigation icons and labels.' },
  { id: 'buttonFeedback', label: 'Tactile button feedback', description: 'Add hover lift and press-in feedback to buttons.' },
  { id: 'pageTransitions', label: 'Page transitions', description: 'Animate the page when navigating between routes.' },
  { id: 'staggeredEntrance', label: 'Staggered content entrance', description: 'Reveal page sections and dashboard content in sequence.' },
  { id: 'chartAnimations', label: 'Chart animations', description: 'Animate chart lines when they appear.' },
  { id: 'progressAnimations', label: 'Progress animations', description: 'Animate progress fills and their light glint.' },
];

const STORAGE_KEY = 'medpath-interaction-effects';
const LEGACY_CARD_LIFT_KEY = 'card-lift-enabled';

type Preferences = Record<InteractionEffect, boolean>;
const DEFAULTS: Preferences = {
  cardLift: true, magneticPointer: true, glassReflection: true, layeredElevation: true,
  sidebarIndicator: true, iconMovement: true, buttonFeedback: true, pageTransitions: true,
  staggeredEntrance: true, chartAnimations: true, progressAnimations: true,
};

@Injectable({ providedIn: 'root' })
export class InteractionPreferencesService {
  readonly preferences = signal<Preferences>(this.readPreferences());

  constructor() {
    this.apply(this.preferences());
    effect(() => {
      const preferences = this.preferences();
      this.apply(preferences);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      // Keep the original preference key in sync for older builds.
      localStorage.setItem(LEGACY_CARD_LIFT_KEY, String(preferences.cardLift));
    });
  }

  isEnabled(effect: InteractionEffect): boolean {
    return this.preferences()[effect];
  }

  toggle(effect: InteractionEffect): void {
    this.preferences.update(current => ({ ...current, [effect]: !current[effect] }));
  }

  private apply(preferences: Preferences): void {
    const root = document.documentElement;
    for (const [key, enabled] of Object.entries(preferences)) {
      const attribute = 'data-effect-' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      if (enabled) root.removeAttribute(attribute);
      else root.setAttribute(attribute, 'off');
    }
  }

  private readPreferences(): Preferences {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try { return { ...DEFAULTS, ...JSON.parse(stored) } as Preferences; } catch { /* use defaults */ }
    }
    return { ...DEFAULTS, cardLift: localStorage.getItem(LEGACY_CARD_LIFT_KEY) !== 'false' };
  }
}
