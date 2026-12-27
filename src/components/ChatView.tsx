import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  Cloud,
  Copy,
  Download,
  Languages,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ChatRoom,
  DirectoryEntry,
  FriendRequest,
  LessonConfig,
  StudyChatMessage,
} from '../types';
import { getTextDir } from '../data/languages';
import { translateText } from '../lib/translate';
import { LanguagePicker } from './LanguagePicker';
import {
  addMemberToGroup,
  createStudyGroup,
  deleteRoomMessage,
  ensureDirectoryEntry,
  ensureDmRoom,
  findLearnerByFriendCode,
  leaveStudyGroup,
  removeFriendConnection,
  respondToFriendRequest,
  sendFriendRequest,
  sendRoomMessage,
  subscribeChatRooms,
  subscribeFriendRequests,
  subscribeRoomMessages,
  updateDirectoryProfile,
} from '../lib/socialChat';

interface ChatViewProps {
  user: User | null;
  currentLesson: LessonConfig;
  onOpenAuth: () => void;
  onPendingCountChange?: (count: number) => void;
}

type SidebarTab = 'chats' | 'friends' | 'requests';

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ChatView({
  user,
  currentLesson,
  onOpenAuth,
  onPendingCountChange,
}: ChatViewProps) {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('chats');
  const [myCard, setMyCard] = useState<DirectoryEntry | null>(null);
  const [studyTagDraft, setStudyTagDraft] = useState('');
  const [editingTag, setEditingTag] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<StudyChatMessage[]>([]);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Add friend state
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [searchingCode, setSearchingCode] = useState(false);
  const [foundLearner, setFoundLearner] = useState<DirectoryEntry | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Group creation modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupSubject, setGroupSubject] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Group info drawer
  const [showMembersPanel, setShowMembersPanel] = useState(false);

  // Message composer & translation
  const [draft, setDraft] = useState('');
  const [tagCurrentTopic, setTagCurrentTopic] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [translateTarget, setTranslateTarget] = useState(
    () => currentLesson.language || 'English'
  );
  const [msgTranslations, setMsgTranslations] = useState<
    Record<string, { lang: string; text: string; visible: boolean }>
  >({});
  const [translatingMsgId, setTranslatingMsgId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Ensure my directory entry and subscribe to friend requests & chat rooms
  useEffect(() => {
    if (!user) {
      setMyCard(null);
      setRequests([]);
      setRooms([]);
      setActiveRoomId(null);
      setMessages([]);
      onPendingCountChange?.(0);
      return;
    }

    let active = true;
    setLoadingProfile(true);
    setChatError(null);

    const defaultTag = [
      currentLesson.studentClass ? `Class ${currentLesson.studentClass}` : '',
      currentLesson.subject || '',
    ]
      .filter(Boolean)
      .join(' · ');

    ensureDirectoryEntry(user, defaultTag)
      .then((entry) => {
        if (!active) return;
        setMyCard(entry);
        setStudyTagDraft(entry.studyTag);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Directory setup error:', err);
        setChatError('Could not initialize your study chat profile. Check Firestore permissions.');
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });

    const unsubReqs = subscribeFriendRequests(
      user.uid,
      (list) => {
        setRequests(list);
      },
      (err) => {
        console.error('Friend request listener error:', err);
      }
    );

    const unsubRooms = subscribeChatRooms(
      user.uid,
      (list) => {
        setRooms(list);
      },
      (err) => {
        console.error('Chat rooms listener error:', err);
      }
    );

    return () => {
      active = false;
      unsubReqs();
      unsubRooms();
    };
    // Intentionally keyed only on user identity to avoid recreating listeners on lesson edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Derived friend lists
  const { acceptedFriends, incomingPending, outgoingPending } = useMemo(() => {
    if (!user) {
      return { acceptedFriends: [], incomingPending: [], outgoingPending: [] };
    }
    const accepted: Array<{ requestId: string; uid: string; displayName: string; code: string }> = [];
    const incoming: FriendRequest[] = [];
    const outgoing: FriendRequest[] = [];

    requests.forEach((req) => {
      if (req.status === 'accepted') {
        const isSender = req.fromUid === user.uid;
        accepted.push({
          requestId: req.id,
          uid: isSender ? req.toUid : req.fromUid,
          displayName: isSender ? req.toName : req.fromName,
          code: isSender ? req.toCode : req.fromCode,
        });
      } else if (req.status === 'pending') {
        if (req.toUid === user.uid) incoming.push(req);
        else outgoing.push(req);
      }
    });

    return { acceptedFriends: accepted, incomingPending: incoming, outgoingPending: outgoing };
  }, [requests, user]);

  useEffect(() => {
    onPendingCountChange?.(incomingPending.length);
  }, [incomingPending.length, onPendingCountChange]);

  // Auto-select first room if active room disappeared or none chosen on desktop
  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) || null,
    [rooms, activeRoomId]
  );

  useEffect(() => {
    if (!activeRoomId && rooms.length > 0 && window.innerWidth >= 1024) {
      setActiveRoomId(rooms[0].id);
    } else if (activeRoomId && rooms.length > 0 && !rooms.some((r) => r.id === activeRoomId)) {
      setActiveRoomId(rooms[0].id);
    }
  }, [rooms, activeRoomId]);

  // Subscribe to messages for the active room
  useEffect(() => {
    if (!activeRoomId || !user) {
      setMessages([]);
      return;
    }
    setShowMembersPanel(false);
    setChatError(null);
    setMsgTranslations({});
    const unsub = subscribeRoomMessages(
      activeRoomId,
      (list) => setMessages(list),
      (err) => {
        console.error('Messages listener error:', err);
        setChatError('Could not load messages for this chat right now.');
      }
    );
    return () => unsub();
  }, [activeRoomId, user]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeRoomId]);

  useEffect(() => {
    if (!groupModalOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setGroupModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [groupModalOpen]);

  const getRoomTitle = (room: ChatRoom): string => {
    if (room.type === 'group') return room.name || 'Study Group';
    const otherId = room.memberIds.find((id) => id !== user?.uid);
    if (otherId && room.memberNames[otherId]) return room.memberNames[otherId];
    return 'Direct Chat';
  };

  const handleCopyFriendCode = async () => {
    if (!myCard?.friendCode) return;
    try {
      await navigator.clipboard.writeText(myCard.friendCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleSaveStudyTag = async (e: FormEvent) => {
    e.preventDefault();
    if (!myCard) return;
    try {
      await updateDirectoryProfile(myCard.uid, myCard.displayName, studyTagDraft);
      setMyCard((prev) => (prev ? { ...prev, studyTag: studyTagDraft.trim().slice(0, 60) } : null));
      setEditingTag(false);
    } catch {
      setFriendError('Could not update your study tag.');
    }
  };

  const handleLookupFriend = async (e: FormEvent) => {
    e.preventDefault();
    setFriendError(null);
    setFriendNotice(null);
    setFoundLearner(null);
    const cleaned = friendCodeInput.trim().toUpperCase();
    if (!cleaned) {
      setFriendError('Enter a friend code (for example, TIB-A7K9M2).');
      return;
    }
    if (myCard && cleaned === myCard.friendCode) {
      setFriendError("That's your own friend code! Share it with a friend so they can add you.");
      return;
    }
    setSearchingCode(true);
    try {
      const learner = await findLearnerByFriendCode(cleaned);
      if (!learner) {
        setFriendError('No learner found with that code. Double-check the letters and numbers.');
        return;
      }
      setFoundLearner(learner);
    } catch {
      setFriendError('Could not search right now. Please try again.');
    } finally {
      setSearchingCode(false);
    }
  };

  const handleSendFriendRequest = async (target: DirectoryEntry) => {
    if (!myCard) return;
    setFriendError(null);
    setFriendNotice(null);
    setBusyActionId(target.uid);
    try {
      await sendFriendRequest(myCard, target);
      setFriendNotice(`Friend request sent to ${target.displayName}.`);
      setFoundLearner(null);
      setFriendCodeInput('');
      setSidebarTab('requests');
    } catch (err) {
      setFriendError(err instanceof Error ? err.message : 'Could not send friend request.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRespondRequest = async (req: FriendRequest, decision: 'accepted' | 'declined') => {
    setBusyActionId(req.id);
    setFriendError(null);
    try {
      const dmRoomId = await respondToFriendRequest(req, decision);
      if (decision === 'accepted' && dmRoomId) {
        setActiveRoomId(dmRoomId);
        setSidebarTab('chats');
      }
    } catch {
      setFriendError('Could not update that request. Please try again.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRemoveConnection = async (reqId: string) => {
    setBusyActionId(reqId);
    setFriendError(null);
    try {
      await removeFriendConnection(reqId);
    } catch {
      setFriendError('Could not remove connection.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleOpenFriendDm = async (friend: { uid: string; displayName: string }) => {
    if (!myCard) return;
    setBusyActionId(friend.uid);
    setChatError(null);
    try {
      const room = await ensureDmRoom(
        { uid: myCard.uid, displayName: myCard.displayName },
        friend
      );
      setActiveRoomId(room.id);
      setSidebarTab('chats');
    } catch {
      setChatError('Could not open direct message right now.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!myCard) return;
    setGroupError(null);
    if (!groupName.trim()) {
      setGroupError('Please enter a name for your study group.');
      return;
    }
    setCreatingGroup(true);
    try {
      const members = acceptedFriends
        .filter((f) => selectedMemberIds.includes(f.uid))
        .map((f) => ({ uid: f.uid, displayName: f.displayName }));
      const room = await createStudyGroup({
        creator: { uid: myCard.uid, displayName: myCard.displayName },
        name: groupName,
        subject: groupSubject,
        description: groupDesc,
        members,
      });
      setGroupName('');
      setGroupSubject('');
      setGroupDesc('');
      setSelectedMemberIds([]);
      setGroupModalOpen(false);
      setActiveRoomId(room.id);
      setSidebarTab('chats');
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Could not create study group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleAddFriendToActiveGroup = async (friend: { uid: string; displayName: string }) => {
    if (!activeRoom || activeRoom.type !== 'group') return;
    setBusyActionId(`add-${friend.uid}`);
    setChatError(null);
    try {
      await addMemberToGroup(activeRoom, friend);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not add friend to group.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeRoom || !user || activeRoom.type !== 'group') return;
    setBusyActionId('leave-group');
    try {
      await leaveStudyGroup(activeRoom, user.uid);
      setActiveRoomId(null);
      setShowMembersPanel(false);
    } catch {
      setChatError('Could not leave this group.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSendMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!activeRoom || !myCard || sending) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setChatError(null);
    setDraft('');
    try {
      await sendRoomMessage({
        roomId: activeRoom.id,
        sender: { uid: myCard.uid, displayName: myCard.displayName },
        text,
        topicTag: tagCurrentTopic ? currentLesson.topic : '',
      });
      textareaRef.current?.focus();
    } catch {
      setDraft(text);
      setChatError('Message could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleShareCurrentLesson = async () => {
    if (!activeRoom || !myCard || sending || !currentLesson.topic.trim()) return;
    setSending(true);
    setChatError(null);
    const snippet = currentLesson.lessonText.trim().slice(0, 260);
    const message = `Let's discuss "${currentLesson.topic}" (Class ${
      currentLesson.studentClass || '—'
    } · ${currentLesson.subject || 'General'}).\n\n${snippet}${
      currentLesson.lessonText.trim().length > 260 ? '…' : ''
    }\n\nHow would you explain this in your own words?`;
    try {
      await sendRoomMessage({
        roomId: activeRoom.id,
        sender: { uid: myCard.uid, displayName: myCard.displayName },
        text: message,
        topicTag: currentLesson.topic,
      });
    } catch {
      setChatError('Could not share lesson prompt.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleTranslateChatMessage = async (msg: StudyChatMessage) => {
    setChatError(null);
    const existing = msgTranslations[msg.id];
    if (existing && existing.lang === translateTarget) {
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: { ...existing, visible: !existing.visible },
      }));
      return;
    }
    setTranslatingMsgId(msg.id);
    try {
      const result = await translateText(msg.text, translateTarget, 'auto');
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: {
          lang: translateTarget,
          text: result.translatedText,
          visible: true,
        },
      }));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not translate this message.');
    } finally {
      setTranslatingMsgId(null);
    }
  };

  const handleDownloadRoomTranscript = () => {
    if (!activeRoom || messages.length === 0) return;
    const title = getRoomTitle(activeRoom);
    const lines = [
      `Teach It Back Study Chat Transcript — ${title}`,
      `Exported: ${new Date().toLocaleString()}`,
      '',
      ...messages.map((m) => {
        const who = m.senderUid === user?.uid ? 'You' : m.senderName;
        const tag = m.topicTag ? ` [${m.topicTag}]` : '';
        const tr = msgTranslations[m.id];
        const base = `[${formatMessageTime(m.createdAtIso)}] ${who}${tag}: ${m.text}`;
        return tr?.visible && tr.text ? `${base}\n    (${tr.lang}): ${tr.text}` : base;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'chat';
    a.href = url;
    a.download = `study-chat-transcript-${slug}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-20">
        <motion.section
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="rounded-2xl border border-[#d5dfd9] bg-white p-8 text-center sm:p-12"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 border border-[#d5dfd9]">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-[#10241c]">
            Study Chat & Groups
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
            Add classmates with a private friend code, chat one-on-one about tricky lessons, and create study groups to teach topics back to each other in real time.
          </p>
          <div className="mt-7 grid grid-cols-1 gap-3 text-left sm:grid-cols-3 border-y border-[#eef2ef] py-5">
            <div>
              <p className="font-display text-sm font-semibold text-[#10241c]">01. Add friends</p>
              <p className="mt-0.5 text-xs text-slate-500">Exchange a simple code without sharing your email.</p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-[#10241c]">02. Direct chats</p>
              <p className="mt-0.5 text-xs text-slate-500">Discuss concepts live and share lesson snippets.</p>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-[#10241c]">03. Study groups</p>
              <p className="mt-0.5 text-xs text-slate-500">Bring up to 20 friends together by subject.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-7 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
          >
            <Cloud className="h-4 w-4" aria-hidden="true" />
            <span>Sign in to open Study Chat</span>
          </button>
        </motion.section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Sidebar: Friend Code + Tabs (Chats / Friends / Requests) */}
        <aside className="flex flex-col rounded-xl border border-[#d5dfd9] bg-white lg:col-span-4 min-h-[420px] lg:h-[calc(100vh-7.5rem)] overflow-hidden">
          {/* Header + My Friend Code */}
          <div className="border-b border-[#e5ece8] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-lg font-bold text-[#10241c]">Study Chat</h1>
              <button
                type="button"
                onClick={() => {
                  setGroupError(null);
                  setGroupSubject(currentLesson.subject || '');
                  setGroupModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#10241c] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#19382c] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New group</span>
              </button>
            </div>

            {loadingProfile ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" aria-hidden="true" />
                <span>Preparing your friend code…</span>
              </div>
            ) : myCard ? (
              <div className="mt-3 rounded-lg border border-[#e5ece8] bg-[#f7faf8] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500">Your friend code</p>
                    <p className="font-mono text-sm font-medium tracking-wide text-[#10241c]">
                      {myCard.friendCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyFriendCode}
                    className="inline-flex items-center gap-1 rounded-md border border-[#d5dfd9] bg-white px-2.5 py-1 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                {editingTag ? (
                  <form onSubmit={handleSaveStudyTag} className="mt-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={studyTagDraft}
                      maxLength={60}
                      onChange={(e) => setStudyTagDraft(e.target.value)}
                      placeholder="e.g. Class 8 · Science"
                      className="flex-1 min-w-0 rounded border border-[#d5dfd9] bg-white px-2 py-1 text-xs text-[#10241c] focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudyTagDraft(myCard.studyTag);
                        setEditingTag(false);
                      }}
                      className="px-1.5 py-1 text-[11px] text-slate-500 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">{myCard.studyTag || 'No study tag yet'}</span>
                    <button
                      type="button"
                      onClick={() => setEditingTag(true)}
                      className="text-emerald-800 hover:underline cursor-pointer shrink-0"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </div>
            ) : null}

            {/* Tabs */}
            <div
              className="mt-3 flex items-center gap-1 rounded-lg bg-[#eef2ef] p-1"
              role="tablist"
              aria-label="Study chat sections"
            >
              {([
                ['chats', `Chats (${rooms.length})`],
                ['friends', `Friends (${acceptedFriends.length})`],
                [
                  'requests',
                  incomingPending.length > 0
                    ? `Requests (${incomingPending.length})`
                    : 'Requests',
                ],
              ] as Array<[SidebarTab, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === id}
                  onClick={() => {
                    setSidebarTab(id);
                    setFriendError(null);
                    setFriendNotice(null);
                  }}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    sidebarTab === id
                      ? 'bg-white text-[#10241c] shadow-xs'
                      : 'text-slate-600 hover:text-[#10241c]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sidebar Body */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4">
            {sidebarTab === 'chats' && (
              rooms.length === 0 ? (
                <div className="py-10 text-center">
                  <MessageSquare className="mx-auto h-7 w-7 text-slate-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-[#10241c]">No study chats yet</p>
                  <p className="mt-1 text-xs text-slate-500 max-w-[220px] mx-auto">
                    Add a classmate using their friend code or start a new study group.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSidebarTab('friends')}
                      className="rounded-lg border border-[#d5dfd9] bg-white px-3 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
                    >
                      Add friend
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupModalOpen(true)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      Create group
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="space-y-1">
                  {rooms.map((room) => {
                    const active = room.id === activeRoomId;
                    const title = getRoomTitle(room);
                    return (
                      <li key={room.id}>
                        <button
                          type="button"
                          onClick={() => setActiveRoomId(room.id)}
                          className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-50 border border-emerald-700/30'
                              : 'hover:bg-slate-50 border border-transparent'
                          }`}
                        >
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                              room.type === 'group'
                                ? 'bg-[#10241c] text-white'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {room.type === 'group' ? (
                              <Users className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              getInitials(title)
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-[#10241c]">
                                {title}
                              </p>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                                {formatMessageTime(room.lastMessageAtIso)}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {room.type === 'group'
                                ? `${room.memberIds.length} ${
                                    room.memberIds.length === 1 ? 'member' : 'members'
                                  }${room.subject ? ` · ${room.subject}` : ''}`
                                : room.lastMessageText || 'Start discussing your studies'}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            )}

            {sidebarTab === 'friends' && (
              <div className="space-y-4">
                <form onSubmit={handleLookupFriend} className="space-y-2">
                  <label htmlFor="friend-code-input" className="block text-xs font-medium text-[#10241c]">
                    Add a friend by code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="friend-code-input"
                      type="text"
                      value={friendCodeInput}
                      onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. TIB-A7K9M2"
                      className="flex-1 min-w-0 rounded-lg border border-[#d5dfd9] bg-white px-3 py-2 font-mono text-xs uppercase text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                    />
                    <button
                      type="submit"
                      disabled={searchingCode || !myCard}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {searchingCode ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Find</span>
                    </button>
                  </div>
                </form>

                {friendError && (
                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {friendError}
                  </p>
                )}
                {friendNotice && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    {friendNotice}
                  </p>
                )}

                {foundLearner && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-700/40 bg-emerald-50/50 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#10241c]">
                        {foundLearner.displayName}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {foundLearner.friendCode}
                        {foundLearner.studyTag ? ` · ${foundLearner.studyTag}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyActionId === foundLearner.uid}
                      onClick={() => handleSendFriendRequest(foundLearner)}
                      className="rounded-lg bg-[#10241c] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#19382c] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Send request
                    </button>
                  </motion.div>
                )}

                <div className="border-t border-[#eef2ef] pt-3">
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Your friends ({acceptedFriends.length})
                  </p>
                  {acceptedFriends.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No friends added yet. Share your code above or enter theirs to connect.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#eef2ef]">
                      {acceptedFriends.map((friend) => (
                        <li key={friend.requestId} className="flex items-center justify-between gap-2 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-900">
                              {getInitials(friend.displayName)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#10241c]">
                                {friend.displayName}
                              </p>
                              <p className="font-mono text-[10px] text-slate-400">
                                {friend.code}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busyActionId === friend.uid}
                              onClick={() => handleOpenFriendDm(friend)}
                              className="rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer"
                            >
                              Chat
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${friend.displayName}`}
                              disabled={busyActionId === friend.requestId}
                              onClick={() => handleRemoveConnection(friend.requestId)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {sidebarTab === 'requests' && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Incoming ({incomingPending.length})
                  </p>
                  {incomingPending.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      No incoming friend requests.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {incomingPending.map((req) => (
                        <li
                          key={req.id}
                          className="rounded-xl border border-[#d5dfd9] bg-[#f7faf8] p-3"
                        >
                          <p className="text-sm font-semibold text-[#10241c]">{req.fromName}</p>
                          <p className="font-mono text-[10px] text-slate-500">{req.fromCode}</p>
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              disabled={busyActionId === req.id}
                              onClick={() => handleRespondRequest(req, 'accepted')}
                              className="flex-1 rounded-lg bg-emerald-700 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyActionId === req.id}
                              onClick={() => handleRespondRequest(req, 'declined')}
                              className="flex-1 rounded-lg border border-[#d5dfd9] bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-[#eef2ef] pt-3">
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Sent ({outgoingPending.length})
                  </p>
                  {outgoingPending.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      No pending sent requests.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#eef2ef]">
                      {outgoingPending.map((req) => (
                        <li key={req.id} className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#10241c]">
                              {req.toName}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {req.toCode} · Pending
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busyActionId === req.id}
                            onClick={() => handleRemoveConnection(req.id)}
                            className="text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Right Conversation Pane */}
        <section className="flex flex-col rounded-xl border border-[#d5dfd9] bg-white lg:col-span-8 min-h-[520px] lg:h-[calc(100vh-7.5rem)] overflow-hidden">
          {!activeRoom ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#d5dfd9] bg-[#f7faf8] text-emerald-800">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-xl font-semibold text-[#10241c]">
                Pick a chat or create a study group
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                Select a friend or group on the left to talk through lessons, quiz each other, and swap notes live.
              </p>
            </div>
          ) : (
            <>
              {/* Active Room Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5ece8] px-5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      activeRoom.type === 'group'
                        ? 'bg-[#10241c] text-white'
                        : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {activeRoom.type === 'group' ? (
                      <Users className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      getInitials(getRoomTitle(activeRoom))
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-[#10241c] truncate">
                      {getRoomTitle(activeRoom)}
                    </h2>
                    <p className="text-xs text-slate-500 truncate">
                      {activeRoom.type === 'group'
                        ? `${activeRoom.memberIds.length} members${
                            activeRoom.subject ? ` · ${activeRoom.subject}` : ''
                          }${activeRoom.description ? ` · ${activeRoom.description}` : ''}`
                        : 'Direct study chat'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <LanguagePicker
                    value={translateTarget}
                    onChange={setTranslateTarget}
                    compact
                    align="right"
                    ariaLabel="Chat translation language"
                  />
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDownloadRoomTranscript}
                      title="Download chat transcript as .txt"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Transcript</span>
                    </button>
                  )}
                  {currentLesson.topic.trim() && (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={handleShareCurrentLesson}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-emerald-50 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span className="hidden sm:inline">Share lesson</span>
                    </button>
                  )}
                  {activeRoom.type === 'group' && (
                    <button
                      type="button"
                      onClick={() => setShowMembersPanel((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d5dfd9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#10241c] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Members</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Expandable group members drawer */}
              <AnimatePresence initial={false}>
                {showMembersPanel && activeRoom.type === 'group' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="overflow-hidden border-b border-[#e5ece8] bg-[#f7faf8]"
                  >
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#10241c]">
                          Group members ({activeRoom.memberIds.length}/20)
                        </p>
                        <button
                          type="button"
                          disabled={busyActionId === 'leave-group'}
                          onClick={handleLeaveGroup}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                        >
                          <LogOut className="h-3 w-3" aria-hidden="true" />
                          <span>Leave group</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeRoom.memberIds.map((uid) => (
                          <span
                            key={uid}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#d5dfd9] bg-white px-2.5 py-1 text-xs text-[#10241c]"
                          >
                            {activeRoom.memberNames[uid] || 'Learner'}
                            {uid === activeRoom.createdBy && (
                              <span className="text-[10px] text-emerald-800">· Creator</span>
                            )}
                          </span>
                        ))}
                      </div>
                      {acceptedFriends.some((f) => !activeRoom.memberIds.includes(f.uid)) && (
                        <div className="border-t border-[#e5ece8] pt-3">
                          <p className="text-[11px] font-medium text-slate-500 mb-2">
                            Invite friends to this group:
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {acceptedFriends
                              .filter((f) => !activeRoom.memberIds.includes(f.uid))
                              .map((f) => (
                                <button
                                  key={f.uid}
                                  type="button"
                                  disabled={busyActionId === `add-${f.uid}`}
                                  onClick={() => handleAddFriendToActiveGroup(f)}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-700/40 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                  <span>{f.displayName}</span>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Live Messages Stream with Spring Physics */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
                {messages.length === 0 && (
                  <p className="py-12 text-center text-sm text-slate-500">
                    Say hello or tap “Share lesson” to start discussing your studies!
                  </p>
                )}

                <AnimatePresence initial={false} mode="popLayout">
                  {messages.map((msg) => {
                    const isMe = msg.senderUid === user.uid;
                    return (
                      <motion.article
                        key={msg.id}
                        layout="position"
                        initial={{
                          opacity: 0,
                          y: 14,
                          x: isMe ? 12 : -12,
                          scale: 0.94,
                        }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          x: 0,
                          scale: 1,
                        }}
                        exit={{
                          opacity: 0,
                          scale: 0.95,
                          transition: { duration: 0.14 },
                        }}
                        transition={{
                          type: 'spring',
                          stiffness: 420,
                          damping: 27,
                          mass: 0.8,
                        }}
                        className={`group flex gap-2.5 will-change-transform ${
                          isMe ? 'flex-row-reverse items-start' : 'items-start'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold mt-0.5 ${
                            isMe
                              ? 'bg-[#10241c] text-white'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {getInitials(msg.senderName)}
                        </div>
                        <div className={`max-w-[78%] min-w-0 ${isMe ? 'flex flex-col items-end' : ''}`}>
                          <div className="mb-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                            <span className="font-medium text-slate-800">
                              {isMe ? 'You' : msg.senderName}
                            </span>
                            {msg.topicTag && (
                              <span className="text-emerald-800 font-medium">
                                · {msg.topicTag}
                              </span>
                            )}
                            <span className="font-mono tabular-nums">
                              {formatMessageTime(msg.createdAtIso)}
                            </span>
                          </div>
                          <div
                            className={`rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                              isMe
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-50 border border-slate-200 text-slate-900'
                            }`}
                          >
                            <p
                              dir={getTextDir(msg.text)}
                              className="whitespace-pre-wrap break-words"
                            >
                              {msg.text}
                            </p>
                            {msgTranslations[msg.id]?.visible && (
                              <div
                                dir={getTextDir(msgTranslations[msg.id].text, msgTranslations[msg.id].lang)}
                                className={`mt-2 border-t pt-1.5 text-xs leading-relaxed ${
                                  isMe
                                    ? 'border-white/25 text-emerald-50'
                                    : 'border-slate-200 text-slate-700'
                                }`}
                              >
                                <p className={`text-[10px] font-semibold uppercase tracking-wide mb-0.5 ${isMe ? 'text-emerald-100' : 'text-emerald-800'}`}>
                                  {msgTranslations[msg.id].lang}
                                </p>
                                <p className="whitespace-pre-wrap break-words">
                                  {msgTranslations[msg.id].text}
                                </p>
                              </div>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-3">
                            <button
                              type="button"
                              disabled={translatingMsgId === msg.id}
                              onClick={() => handleTranslateChatMessage(msg)}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                            >
                              {translatingMsgId === msg.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Languages className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>
                                {msgTranslations[msg.id]?.lang === translateTarget &&
                                msgTranslations[msg.id]?.visible
                                  ? 'Hide'
                                  : `Translate`}
                              </span>
                            </button>
                            {isMe && (
                              <button
                                type="button"
                                onClick={() => deleteRoomMessage(activeRoom.id, msg.id).catch(() => {})}
                                aria-label="Delete message"
                                className="inline-flex items-center gap-1 text-[11px] text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-700 cursor-pointer focus-visible:opacity-100"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </AnimatePresence>

                <div ref={scrollEndRef} />
              </div>

              {chatError && (
                <div
                  role="alert"
                  className="mx-5 mb-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
                >
                  {chatError}
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="border-t border-[#e5ece8] bg-[#f7faf8] px-4 py-3 sm:px-5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {currentLesson.topic.trim() ? (
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={tagCurrentTopic}
                        onChange={(e) => setTagCurrentTopic(e.target.checked)}
                        className="accent-emerald-700 rounded cursor-pointer"
                      />
                      <span>
                        Tag current topic: <span className="font-medium text-[#10241c]">{currentLesson.topic}</span>
                      </span>
                    </label>
                  ) : (
                    <span />
                  )}
                  <span className="text-[11px] text-slate-400">Enter to send · Shift+Enter newline</span>
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    ref={textareaRef}
                    dir={getTextDir(draft)}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={2}
                    maxLength={2000}
                    placeholder={`Message ${getRoomTitle(activeRoom)} in any language…`}
                    className="flex-1 resize-none rounded-lg border border-[#d5dfd9] bg-white px-3.5 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>

      {/* Create Study Group Modal */}
      <AnimatePresence>
        {groupModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#10241c]/55 p-3 sm:p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-group-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setGroupModalOpen(false);
            }}
          >
            <motion.form
              onSubmit={handleCreateGroup}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              className="relative mx-auto w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-[#d5dfd9] bg-white p-5 shadow-xl sm:p-7"
            >
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                aria-label="Close create group dialog"
                className="absolute right-4 top-4 rounded-lg p-2 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <h2 id="create-group-title" className="font-display text-xl font-bold text-[#10241c]">
                Create a study group
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Discuss topics, share textbook notes, and quiz friends together.
              </p>

              <div className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="group-name" className="block text-xs font-medium text-[#10241c]">
                    Group name
                  </label>
                  <input
                    id="group-name"
                    type="text"
                    required
                    maxLength={80}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="e.g. Class 8 Science Prep"
                    className="mt-1 w-full rounded-lg border border-[#d5dfd9] px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div>
                  <label htmlFor="group-subject" className="block text-xs font-medium text-[#10241c]">
                    Subject (optional)
                  </label>
                  <input
                    id="group-subject"
                    type="text"
                    maxLength={60}
                    value={groupSubject}
                    onChange={(e) => setGroupSubject(e.target.value)}
                    placeholder="e.g. Science"
                    className="mt-1 w-full rounded-lg border border-[#d5dfd9] px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div>
                  <label htmlFor="group-desc" className="block text-xs font-medium text-[#10241c]">
                    Study goal (optional)
                  </label>
                  <textarea
                    id="group-desc"
                    rows={2}
                    maxLength={200}
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder="e.g. Revise Photosynthesis and Water Cycle before Friday."
                    className="mt-1 w-full resize-none rounded-lg border border-[#d5dfd9] px-3 py-2 text-sm text-[#10241c] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                  />
                </div>

                <div>
                  <p className="text-xs font-medium text-[#10241c] mb-1.5">
                    Invite friends ({selectedMemberIds.length} selected)
                  </p>
                  {acceptedFriends.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#d5dfd9] bg-[#f7faf8] px-3 py-2.5 text-xs text-slate-500">
                      You can create the group now and invite friends anytime after adding them by code.
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-[#d5dfd9] divide-y divide-[#eef2ef]">
                      {acceptedFriends.map((f) => {
                        const checked = selectedMemberIds.includes(f.uid);
                        return (
                          <label
                            key={f.uid}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-[#f7faf8]"
                          >
                            <span className="truncate text-[#10241c]">{f.displayName}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedMemberIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== f.uid)
                                    : [...prev, f.uid]
                                )
                              }
                              className="accent-emerald-700 cursor-pointer"
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {groupError && (
                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {groupError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setGroupModalOpen(false)}
                    className="rounded-lg border border-[#d5dfd9] bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingGroup}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    {creatingGroup && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Create group</span>
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
