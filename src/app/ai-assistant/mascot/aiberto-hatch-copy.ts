/**
 * aiberto-hatch-copy — localized first-run intro lines for Aiberto.
 * Location: src/app/ai-assistant/mascot/aiberto-hatch-copy.ts
 */

export type AibertoIntroLocale = 'de' | 'en' | 'es' | 'fr';

export type AibertoHatchCopy = {
  title: string;
  /** Indignant question after hatching. */
  rant: string;
  yesLabel: string;
  noLabel: string;
  yesReply: string;
  noReply: string;
  /** After Ja: ask which LLM subscription / API to wire. */
  connectPrompt: string;
  connectSkip: string;
  /** After “Später verbinden” — AI/rules nudge before magic teleport. */
  skipReply: string;
  eggLabel: string;
};

const COPY: Record<AibertoIntroLocale, AibertoHatchCopy> = {
  de: {
    title: 'Aiberto',
    rant: 'What the Fuck… Hast du mich gerade ernsthaft aus dem Ei geholt, damit ich hier jetzt deinen Assistenten spiele?',
    yesLabel: 'Ja',
    noLabel: 'Nein',
    yesReply: 'Na gut, Aiberto, stets zu deinen Diensten.',
    noReply: 'Ja dann geh ich wieder pennen. Beschwör mich, wenn du nicht klar kommst.',
    connectPrompt:
      'Okay — mit welcher AI willst du mich verbinden, damit Berto vollständig ist?',
    connectSkip: 'Später in Organize (Aiberto)',
    skipReply:
      'Berto braucht AI, um dir wirklich nützlich zu sein. Aber du kannst dir die Regeln von SagaTree Core bei mir jederzeit durchlesen. Geht auch ohne AI.',
    eggLabel: 'Geheimnisvolles Ei — Aiberto freischalten',
  },
  en: {
    title: 'Aiberto',
    rant: 'What the Fuck… Did you seriously just pull me out of an egg so I can play your assistant now?',
    yesLabel: 'Yes',
    noLabel: 'No',
    yesReply: 'Alright.. Aiberto, always at your service.',
    noReply: 'Fine, I’m going back to sleep. Summon me when you’re stuck.',
    connectPrompt: 'Okay — which AI do you want to connect me to so Berto is complete?',
    connectSkip: 'Later in Organize (Aiberto)',
    skipReply:
      'Berto needs AI to be truly useful. But you can read the SagaTree Core rules with me anytime. Works without AI too.',
    eggLabel: 'Mysterious egg — unlock Aiberto',
  },
  es: {
    title: 'Aiberto',
    rant: 'What the Fuck… ¿En serio me sacaste del huevo para que ahora haga de tu asistente?',
    yesLabel: 'Sí',
    noLabel: 'No',
    yesReply: 'Bueno.. Aiberto, siempre a tu servicio.',
    noReply: 'Vale, me vuelvo a dormir. Invócame cuando no puedas solo.',
    connectPrompt: 'Vale — ¿con qué IA te conectamos para que Berto esté completo?',
    connectSkip: 'Más tarde en Organize (Aiberto)',
    skipReply:
      'Berto necesita IA para serte realmente útil. Pero puedes leer las reglas de SagaTree Core conmigo cuando quieras. También sin IA.',
    eggLabel: 'Huevo misterioso — desbloquear a Aiberto',
  },
  fr: {
    title: 'Aiberto',
    rant: 'What the Fuck… Tu m’as sérieusement sorti de l’œuf pour que je joue ton assistant ?',
    yesLabel: 'Oui',
    noLabel: 'Non',
    yesReply: 'Bon.. Aiberto, toujours à ton service.',
    noReply: 'Ok, je retourne dormir. Invoque-moi si tu galères.',
    connectPrompt: 'Ok — à quelle IA te connecter pour que Berto soit complet ?',
    connectSkip: 'Plus tard dans Organize (Aiberto)',
    skipReply:
      'Berto a besoin d’IA pour te être vraiment utile. Mais tu peux lire les règles SagaTree Core avec moi à tout moment. Ça marche aussi sans IA.',
    eggLabel: 'Œuf mystérieux — débloquer Aiberto',
  },
};

/** Resolve intro locale from browser language; UI language setting is still deferred. */
export function resolveAibertoIntroLocale(
  language = typeof navigator !== 'undefined' ? navigator.language : 'de',
): AibertoIntroLocale {
  const code = String(language || 'de')
    .trim()
    .slice(0, 2)
    .toLowerCase();
  if (code === 'en' || code === 'es' || code === 'fr') return code;
  return 'de';
}

export function getAibertoHatchCopy(locale?: AibertoIntroLocale): AibertoHatchCopy {
  return COPY[locale ?? resolveAibertoIntroLocale()];
}
