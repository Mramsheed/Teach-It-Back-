import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  HelpCircle,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { ChatMessage } from '../types';
import { STUDENT_AVATAR_URL } from '../data/sampleLessons';

export type MayaMood = 'happy' | 'confused' | 'teaching' | 'thinking' | 'curious';

export function deriveMayaMood(message?: ChatMessage, isThinking?: boolean): MayaMood {
  if (isThinking) return 'thinking';
  if (!message) return 'curious';
  if (message.notInLesson) return 'confused';
  if (message.kind === 'hint') return 'confused';
  if (message.kind === 'simple_explanation') return 'teaching';
  if (message.kind === 'encouragement' || message.kind === 'report_ready') return 'happy';
  return 'curious';
}

export function getMayaMoodMeta(mood: MayaMood, isAiTeacher: boolean): {
  label: string;
  caption: string;
  ringClass: string;
  badgeBgClass: string;
  pulseColorClass: string;
  captionClass: string;
} {
  switch (mood) {
    case 'happy':
      return {
        label: 'Delighted',
        caption: isAiTeacher ? 'Awesome answer—that clicked!' : 'That clicked! Great explanation.',
        ringClass: 'ring-2 ring-emerald-500/80 border-emerald-200',
        badgeBgClass: 'bg-emerald-600 text-white border-white',
        pulseColorClass: 'bg-emerald-400/35',
        captionClass: 'text-emerald-800',
      };
    case 'confused':
      return {
        label: 'Curious & puzzled',
        caption: isAiTeacher
          ? 'Close! Here is a small hint to help.'
          : 'Hmm, that part sounded a bit confusing.',
        ringClass: 'ring-2 ring-amber-400/90 border-amber-200',
        badgeBgClass: 'bg-amber-500 text-white border-white',
        pulseColorClass: 'bg-amber-400/35',
        captionClass: 'text-amber-800',
      };
    case 'teaching':
      return {
        label: 'Aha moment',
        caption: isAiTeacher
          ? 'Breaking it down step by step.'
          : 'Sorting it out from the lesson text.',
        ringClass: 'ring-2 ring-sky-400/80 border-sky-200',
        badgeBgClass: 'bg-sky-600 text-white border-white',
        pulseColorClass: 'bg-sky-400/30',
        captionClass: 'text-sky-800',
      };
    case 'thinking':
      return {
        label: 'Thinking',
        caption: isAiTeacher ? 'Checking your answer…' : 'Thinking about your explanation…',
        ringClass: 'ring-2 ring-emerald-400/70 border-emerald-200',
        badgeBgClass: 'bg-slate-700 text-white border-white',
        pulseColorClass: 'bg-emerald-400/30',
        captionClass: 'text-slate-600',
      };
    case 'curious':
    default:
      return {
        label: 'Listening',
        caption: isAiTeacher
          ? 'Ready to help you master this lesson.'
          : 'Listening closely to your explanation.',
        ringClass: 'ring-1 ring-slate-200 border-slate-200',
        badgeBgClass: 'bg-emerald-700 text-white border-white',
        pulseColorClass: 'bg-emerald-400/20',
        captionClass: 'text-slate-600',
      };
  }
}

interface MayaReactionAvatarProps {
  mood: MayaMood;
  size?: 'sm' | 'lg';
  avatarBroken: boolean;
  onImageError?: () => void;
  interactive?: boolean;
  className?: string;
}

export function MayaReactionAvatar({
  mood,
  size = 'sm',
  avatarBroken,
  onImageError,
  interactive = true,
  className = '',
}: MayaReactionAvatarProps) {
  const [replayCount, setReplayCount] = useState(0);
  const meta = getMayaMoodMeta(mood, false);

  const dims = size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  const badgeDims = size === 'lg' ? 'h-5 w-5 -right-0.5 -bottom-0.5' : 'h-4 w-4 -right-1 -bottom-0.5';
  const iconDims = size === 'lg' ? 'h-3 w-3' : 'h-2.5 w-2.5';

  const getMotionAnimate = () => {
    switch (mood) {
      case 'happy':
        return {
          y: [0, -4, 0, -2, 0],
          rotate: [0, -6, 6, -3, 0],
          scale: [0.94, 1.07, 1],
        };
      case 'confused':
        return {
          x: [0, -2.5, 2.5, -1.5, 0],
          rotate: [0, -10, 7, -4, 0],
          scale: [0.95, 1.02, 1],
        };
      case 'teaching':
        return {
          y: [0, -3, 0, -2, 0],
          rotate: [0, 3, -2, 0],
          scale: [0.95, 1.04, 1],
        };
      case 'thinking':
        return {
          scale: [1, 1.04, 1],
          rotate: [0, -2, 2, 0],
        };
      case 'curious':
      default:
        return {
          scale: [0.9, 1.04, 1],
          rotate: [0, -4, 0],
        };
    }
  };

  const getMotionTransition = () => {
    if (mood === 'thinking') {
      return {
        duration: 1.6,
        repeat: Infinity,
        ease: 'easeInOut' as const,
      };
    }
    return {
      duration: mood === 'confused' ? 0.62 : 0.56,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    };
  };

  const renderBadgeIcon = () => {
    switch (mood) {
      case 'happy':
        return <Sparkles className={iconDims} aria-hidden="true" />;
      case 'confused':
        return <HelpCircle className={iconDims} aria-hidden="true" />;
      case 'teaching':
        return <Lightbulb className={iconDims} aria-hidden="true" />;
      case 'thinking':
        return (
          <motion.span
            animate={{ opacity: [0.35, 1, 0.35] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
            className="text-[9px] font-bold leading-none"
            aria-hidden="true"
          >
            •••
          </motion.span>
        );
      case 'curious':
      default:
        return <Check className={iconDims} aria-hidden="true" />;
    }
  };

  const showAmbientPulse = mood === 'happy' || mood === 'confused' || mood === 'thinking';

  return (
    <motion.div
      key={`${mood}-${replayCount}`}
      initial={mood === 'thinking' ? false : { scale: 0.88, opacity: 0.85 }}
      animate={getMotionAnimate()}
      transition={getMotionTransition()}
      whileHover={interactive ? { scale: 1.08, rotate: mood === 'confused' ? -8 : 5 } : undefined}
      whileTap={interactive ? { scale: 0.94 } : undefined}
      onClick={interactive ? () => setReplayCount((c) => c + 1) : undefined}
      title={`Maya: ${meta.label}`}
      aria-label={`Maya feels ${meta.label.toLowerCase()}`}
      className={`relative shrink-0 select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
    >
      {showAmbientPulse && (
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0.9, opacity: 0.7 }}
          animate={
            mood === 'thinking'
              ? { scale: [1, 1.32, 1], opacity: [0.45, 0, 0.45] }
              : { scale: [0.95, 1.38], opacity: [0.6, 0] }
          }
          transition={
            mood === 'thinking'
              ? { duration: 1.7, repeat: Infinity, ease: 'easeOut' }
              : { duration: 0.75, ease: 'easeOut' }
          }
          className={`pointer-events-none absolute inset-0 rounded-full ${meta.pulseColorClass}`}
        />
      )}

      {!avatarBroken ? (
        <img
          src={STUDENT_AVATAR_URL}
          alt="Maya"
          referrerPolicy="no-referrer"
          onError={onImageError}
          className={`${dims} rounded-full border object-cover ${meta.ringClass} transition-shadow`}
        />
      ) : (
        <div
          className={`flex ${dims} items-center justify-center rounded-full border bg-emerald-50 font-display text-sm font-semibold text-emerald-800 ${meta.ringClass}`}
        >
          M
        </div>
      )}

      {mood !== 'curious' && (
        <motion.span
          initial={{ scale: 0, rotate: -25 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 20, delay: 0.08 }}
          className={`absolute flex items-center justify-center rounded-full border-2 shadow-sm ${badgeDims} ${meta.badgeBgClass}`}
        >
          {renderBadgeIcon()}
        </motion.span>
      )}
    </motion.div>
  );
}
