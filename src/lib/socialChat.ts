import { User } from 'firebase/auth';
import {
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ChatRoom,
  DirectoryEntry,
  FriendRequest,
  StudyChatMessage,
} from '../types';
import { OperationType, db, handleFirestoreError } from './firebase';

function safeId(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

function clampStr(value: string | undefined | null, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

/** Generate a stable, human-friendly friend code derived from the user's UID. */
export function makeFriendCode(uid: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash1 = 0x811c9dc5;
  let hash2 = 0x01000193;
  for (let i = 0; i < uid.length; i++) {
    const ch = uid.charCodeAt(i);
    hash1 = Math.imul(hash1 ^ ch, 0x01000193) >>> 0;
    hash2 = Math.imul(hash2 ^ (ch + i * 17), 0x85ebca6b) >>> 0;
  }
  const combined = `${hash1.toString(36)}${hash2.toString(36)}`.toUpperCase();
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    const idx = (combined.charCodeAt(i % combined.length) + i * 7 + hash1) % alphabet.length;
    suffix += alphabet[Math.abs(idx) % alphabet.length];
  }
  return `TIB-${suffix}`;
}

export function getPairId(uidA: string, uidB: string): string {
  const [a, b] = [safeId(uidA), safeId(uidB)].sort();
  return `${a}_${b}`.slice(0, 124);
}

export function getDmRoomId(uidA: string, uidB: string): string {
  const [a, b] = [safeId(uidA), safeId(uidB)].sort();
  return `dm_${a}_${b}`.slice(0, 124);
}

export function getDisplayNameFromUser(user: User): string {
  if (user.displayName?.trim()) return clampStr(user.displayName.trim(), 80);
  if (user.isAnonymous) return 'Guest Learner';
  if (user.email?.includes('@')) return clampStr(user.email.split('@')[0], 80);
  return 'Learner';
}

export async function ensureDirectoryEntry(
  user: User,
  studyTag = ''
): Promise<DirectoryEntry> {
  const path = `directory/${user.uid}`;
  const ref = doc(db, 'directory', user.uid);
  const displayName = getDisplayNameFromUser(user);
  const cleanTag = clampStr(studyTag.trim(), 60);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const friendCode = makeFriendCode(user.uid);
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        friendCode,
        studyTag: cleanTag,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid: user.uid,
        displayName,
        friendCode,
        studyTag: cleanTag,
      };
    }
    const data = snap.data();
    return {
      uid: user.uid,
      displayName: String(data.displayName || displayName),
      friendCode: String(data.friendCode || makeFriendCode(user.uid)),
      studyTag: String(data.studyTag || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDirectoryProfile(
  uid: string,
  displayName: string,
  studyTag: string
): Promise<void> {
  const path = `directory/${uid}`;
  const ref = doc(db, 'directory', uid);
  try {
    const cleanName = clampStr(displayName.trim() || 'Learner', 80);
    const cleanTag = clampStr(studyTag.trim(), 60);
    await updateDoc(ref, {
      displayName: cleanName,
      studyTag: cleanTag,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function findLearnerByFriendCode(
  rawCode: string
): Promise<DirectoryEntry | null> {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
  if (normalized.length < 6) return null;
  const path = 'directory';
  try {
    const q = query(
      collection(db, 'directory'),
      where('friendCode', '==', normalized),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const data = snap.docs[0].data();
    return {
      uid: String(data.uid || snap.docs[0].id),
      displayName: String(data.displayName || 'Learner'),
      friendCode: String(data.friendCode || normalized),
      studyTag: String(data.studyTag || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeFriendRequests(
  userId: string,
  onUpdate: (requests: FriendRequest[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'friendRequests';
  const q = query(
    collection(db, 'friendRequests'),
    where('participants', 'array-contains', userId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: FriendRequest[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const status =
          d.status === 'accepted' || d.status === 'declined' ? d.status : 'pending';
        items.push({
          id: String(d.id || docSnap.id),
          fromUid: String(d.fromUid || ''),
          toUid: String(d.toUid || ''),
          fromName: String(d.fromName || 'Learner'),
          toName: String(d.toName || 'Learner'),
          fromCode: String(d.fromCode || ''),
          toCode: String(d.toCode || ''),
          participants: Array.isArray(d.participants) ? d.participants.map(String) : [],
          status,
        });
      });
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Friend requests subscription error:', error, path);
    }
  );
}

export async function sendFriendRequest(
  me: DirectoryEntry,
  target: DirectoryEntry
): Promise<void> {
  if (me.uid === target.uid) {
    throw new Error("You can't add your own friend code.");
  }
  const reqId = getPairId(me.uid, target.uid);
  const path = `friendRequests/${reqId}`;
  const ref = doc(db, 'friendRequests', reqId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const status = existing.data().status;
      if (status === 'accepted') {
        throw new Error(`${target.displayName} is already your friend.`);
      }
      if (status === 'pending') {
        throw new Error(`A friend request between you and ${target.displayName} is already pending.`);
      }
      // If previously declined, delete and recreate cleanly
      await deleteDoc(ref);
    }

    await setDoc(ref, {
      id: reqId,
      fromUid: me.uid,
      toUid: target.uid,
      fromName: clampStr(me.displayName, 80),
      toName: clampStr(target.displayName, 80),
      fromCode: clampStr(me.friendCode, 20),
      toCode: clampStr(target.friendCode, 20),
      participants: [me.uid, target.uid],
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already your friend') ||
        error.message.includes('already pending'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function respondToFriendRequest(
  request: FriendRequest,
  decision: 'accepted' | 'declined'
): Promise<string | null> {
  const path = `friendRequests/${request.id}`;
  const ref = doc(db, 'friendRequests', request.id);
  try {
    await updateDoc(ref, {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'accepted') {
      const dmRoom = await ensureDmRoom(
        { uid: request.toUid, displayName: request.toName },
        { uid: request.fromUid, displayName: request.fromName }
      );
      return dmRoom.id;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFriendConnection(requestId: string): Promise<void> {
  const path = `friendRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, 'friendRequests', requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeChatRooms(
  userId: string,
  onUpdate: (rooms: ChatRoom[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'chatRooms';
  const q = query(
    collection(db, 'chatRooms'),
    where('memberIds', 'array-contains', userId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ChatRoom[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const memberNames: Record<string, string> = {};
        if (d.memberNames && typeof d.memberNames === 'object') {
          Object.entries(d.memberNames as Record<string, unknown>).forEach(([k, v]) => {
            memberNames[k] = String(v ?? 'Learner');
          });
        }
        items.push({
          id: String(d.id || docSnap.id),
          type: d.type === 'group' ? 'group' : 'dm',
          name: String(d.name || ''),
          subject: String(d.subject || ''),
          description: String(d.description || ''),
          memberIds: Array.isArray(d.memberIds) ? d.memberIds.map(String) : [],
          memberNames,
          createdBy: String(d.createdBy || ''),
          lastMessageText: String(d.lastMessageText || ''),
          lastMessageBy: String(d.lastMessageBy || ''),
          lastMessageAtIso: String(d.lastMessageAtIso || ''),
        });
      });
      items.sort((a, b) => {
        const tb = a.lastMessageAtIso ? new Date(b.lastMessageAtIso).getTime() : 0;
        const ta = b.lastMessageAtIso ? new Date(a.lastMessageAtIso).getTime() : 0;
        const numB = b.lastMessageAtIso ? new Date(b.lastMessageAtIso).getTime() : 0;
        const numA = a.lastMessageAtIso ? new Date(a.lastMessageAtIso).getTime() : 0;
        return (Number.isNaN(numB) ? tb : numB) - (Number.isNaN(numA) ? ta : numA);
      });
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Chat rooms subscription error:', error, path);
    }
  );
}

export async function ensureDmRoom(
  me: { uid: string; displayName: string },
  friend: { uid: string; displayName: string }
): Promise<ChatRoom> {
  const roomId = getDmRoomId(me.uid, friend.uid);
  const path = `chatRooms/${roomId}`;
  const ref = doc(db, 'chatRooms', roomId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: roomId,
        type: 'dm',
        name: String(d.name || ''),
        subject: String(d.subject || ''),
        description: String(d.description || ''),
        memberIds: Array.isArray(d.memberIds) ? d.memberIds.map(String) : [me.uid, friend.uid],
        memberNames: (d.memberNames as Record<string, string>) || {
          [me.uid]: me.displayName,
          [friend.uid]: friend.displayName,
        },
        createdBy: String(d.createdBy || me.uid),
        lastMessageText: String(d.lastMessageText || ''),
        lastMessageBy: String(d.lastMessageBy || ''),
        lastMessageAtIso: String(d.lastMessageAtIso || ''),
      };
    }

    const memberIds = [me.uid, friend.uid].sort();
    const memberNames: Record<string, string> = {
      [me.uid]: clampStr(me.displayName, 80),
      [friend.uid]: clampStr(friend.displayName, 80),
    };
    const nowIso = new Date().toISOString();
    await setDoc(ref, {
      id: roomId,
      type: 'dm',
      name: '',
      subject: '',
      description: '',
      memberIds,
      memberNames,
      createdBy: me.uid,
      lastMessageText: '',
      lastMessageBy: '',
      lastMessageAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: roomId,
      type: 'dm',
      name: '',
      subject: '',
      description: '',
      memberIds,
      memberNames,
      createdBy: me.uid,
      lastMessageText: '',
      lastMessageBy: '',
      lastMessageAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createStudyGroup(params: {
  creator: { uid: string; displayName: string };
  name: string;
  subject: string;
  description: string;
  members: Array<{ uid: string; displayName: string }>;
}): Promise<ChatRoom> {
  const roomId = safeId(`grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `chatRooms/${roomId}`;
  const ref = doc(db, 'chatRooms', roomId);
  const cleanName = clampStr(params.name.trim(), 80);
  if (!cleanName) throw new Error('Please give your study group a name.');

  const memberMap = new Map<string, string>();
  memberMap.set(params.creator.uid, clampStr(params.creator.displayName, 80));
  params.members.slice(0, 19).forEach((m) => {
    if (m.uid && m.uid !== params.creator.uid) {
      memberMap.set(m.uid, clampStr(m.displayName || 'Learner', 80));
    }
  });
  const memberIds = Array.from(memberMap.keys());
  const memberNames: Record<string, string> = Object.fromEntries(memberMap.entries());
  const nowIso = new Date().toISOString();
  const cleanSubject = clampStr(params.subject.trim(), 60);
  const cleanDesc = clampStr(params.description.trim(), 200);

  try {
    await setDoc(ref, {
      id: roomId,
      type: 'group',
      name: cleanName,
      subject: cleanSubject,
      description: cleanDesc,
      memberIds,
      memberNames,
      createdBy: params.creator.uid,
      lastMessageText: 'Created study group',
      lastMessageBy: clampStr(params.creator.displayName, 80),
      lastMessageAtIso: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: roomId,
      type: 'group',
      name: cleanName,
      subject: cleanSubject,
      description: cleanDesc,
      memberIds,
      memberNames,
      createdBy: params.creator.uid,
      lastMessageText: 'Created study group',
      lastMessageBy: clampStr(params.creator.displayName, 80),
      lastMessageAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addMemberToGroup(
  room: ChatRoom,
  friend: { uid: string; displayName: string }
): Promise<void> {
  if (room.type !== 'group') return;
  if (room.memberIds.includes(friend.uid)) return;
  if (room.memberIds.length >= 20) {
    throw new Error('Study groups support up to 20 members.');
  }
  const path = `chatRooms/${room.id}`;
  const ref = doc(db, 'chatRooms', room.id);
  const nextIds = [...room.memberIds, friend.uid];
  const nextNames = {
    ...room.memberNames,
    [friend.uid]: clampStr(friend.displayName || 'Learner', 80),
  };
  try {
    await updateDoc(ref, {
      memberIds: nextIds,
      memberNames: nextNames,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveStudyGroup(room: ChatRoom, userId: string): Promise<void> {
  if (room.type !== 'group') return;
  const path = `chatRooms/${room.id}`;
  const ref = doc(db, 'chatRooms', room.id);
  try {
    if (room.memberIds.length <= 1 && room.createdBy === userId) {
      await deleteDoc(ref);
      return;
    }
    const nextIds = room.memberIds.filter((id) => id !== userId);
    const nextNames = { ...room.memberNames };
    delete nextNames[userId];
    if (nextIds.length === 0) return;
    await updateDoc(ref, {
      memberIds: nextIds,
      memberNames: nextNames,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeRoomMessages(
  roomId: string,
  onUpdate: (messages: StudyChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `chatRooms/${roomId}/messages`;
  const q = query(
    collection(db, 'chatRooms', roomId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: StudyChatMessage[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: String(d.id || docSnap.id),
          roomId: String(d.roomId || roomId),
          senderUid: String(d.senderUid || ''),
          senderName: String(d.senderName || 'Learner'),
          text: String(d.text || ''),
          topicTag: String(d.topicTag || ''),
          createdAtIso: String(d.createdAtIso || new Date().toISOString()),
        });
      });
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Messages subscription error:', error, path);
    }
  );
}

export async function sendRoomMessage(params: {
  roomId: string;
  sender: { uid: string; displayName: string };
  text: string;
  topicTag?: string;
}): Promise<void> {
  const cleanText = clampStr(params.text.trim(), 2000);
  if (!cleanText) return;
  const msgId = safeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const msgPath = `chatRooms/${params.roomId}/messages/${msgId}`;
  const roomPath = `chatRooms/${params.roomId}`;
  const nowIso = new Date().toISOString();
  const cleanName = clampStr(params.sender.displayName || 'Learner', 80);
  const cleanTopic = clampStr((params.topicTag || '').trim(), 120);

  try {
    await setDoc(doc(db, 'chatRooms', params.roomId, 'messages', msgId), {
      id: msgId,
      roomId: params.roomId,
      senderUid: params.sender.uid,
      senderName: cleanName,
      text: cleanText,
      topicTag: cleanTopic,
      createdAtIso: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  try {
    await updateDoc(doc(db, 'chatRooms', params.roomId), {
      lastMessageText: clampStr(cleanText, 240),
      lastMessageBy: cleanName,
      lastMessageAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Room preview update warning:', roomPath, error);
  }
}

export async function deleteRoomMessage(
  roomId: string,
  messageId: string
): Promise<void> {
  const path = `chatRooms/${roomId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'chatRooms', roomId, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
