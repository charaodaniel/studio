'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import { ADMIN_FIREBASE_EMAILS } from '@/contexts/FirebaseContext';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const VALID_ROLES = new Set(['Passageiro', 'Motorista', 'Admin', 'Atendente']);
const VALID_DRIVER_STATUS = new Set(['online', 'offline', 'urban-trip', 'rural-trip']);
const VALID_FARE_TYPE = new Set(['fixed', 'km']);
const VALID_RIDE_STATUS = new Set(['requested', 'accepted', 'in_progress', 'completed', 'canceled']);
const VALID_STARTED_BY = new Set(['passenger', 'driver']);

const MAX_ID_LEN = 128;
const MAX_NAME_LEN = 120;
const MAX_EMAIL_LEN = 254;
const MAX_PHONE_LEN = 30;
const MAX_CNPJ_LEN = 32;
const MAX_PIX_LEN = 140;
const MAX_PLATE_LEN = 20;
const MAX_ADDRESS_LEN = 300;
const MAX_DESCRIPTION_LEN = 500;
const MAX_DATE_LEN = 64;

export interface RawDatabaseShape {
  users: any[];
  rides: any[];
  documents?: any[];
  chats?: any[];
  messages?: any[];
  institutional_info?: any;
}

const lastUserSignatures = new Map<string, string>();
const lastRideSignatures = new Map<string, string>();

function sanitizeId(raw: unknown, fallbackPrefix = 'id'): string {
  const value = String(raw || '').trim();
  const cleaned = value.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, MAX_ID_LEN);
  if (cleaned.length >= 1 && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeNumber(raw: unknown, maxVal: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, maxVal);
}

function sanitizeRoles(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [raw];
  const filtered = list
    .map((r) => String(r || '').trim())
    .filter((r) => VALID_ROLES.has(r));
  const unique = Array.from(new Set(filtered)).slice(0, 4);
  return unique.length > 0 ? unique : ['Passageiro'];
}

export function isFirebaseMirrorAdmin(): boolean {
  const current = auth.currentUser;
  return Boolean(
    current?.emailVerified &&
      current.email &&
      ADMIN_FIREBASE_EMAILS.includes(current.email)
  );
}

export function isFirebaseVerifiedUser(): boolean {
  return Boolean(auth.currentUser?.emailVerified);
}

/**
 * Strips all images (avatar, driver_vehicle_photo, base64 data URIs) and splits PII
 * to match firebase-blueprint.json and firestore.rules strictly.
 */
export function sanitizeUserForFirestore(user: any, ownerUid: string) {
  const id = sanitizeId(user?.id, 'usr');
  const roles = sanitizeRoles(user?.role);
  const nowIso = new Date().toISOString();

  const publicDoc: Record<string, any> = {
    id,
    name: clampString(user?.name, MAX_NAME_LEN) || 'Usuário',
    role: roles,
    isDriver: roles.includes('Motorista'),
    disabled: Boolean(user?.disabled),
    created: clampString(user?.created, MAX_DATE_LEN) || nowIso,
    updated: clampString(user?.updated, MAX_DATE_LEN) || nowIso,
    ownerUid: sanitizeId(ownerUid, 'uid'),
  };

  if (typeof user?.driver_status === 'string' && VALID_DRIVER_STATUS.has(user.driver_status)) {
    publicDoc.driver_status = user.driver_status;
  }
  if (typeof user?.driver_vehicle_model === 'string') {
    publicDoc.driver_vehicle_model = clampString(user.driver_vehicle_model, MAX_NAME_LEN);
  }
  if (typeof user?.driver_vehicle_plate === 'string') {
    publicDoc.driver_vehicle_plate = clampString(user.driver_vehicle_plate, MAX_PLATE_LEN);
  }
  if (typeof user?.driver_fare_type === 'string' && VALID_FARE_TYPE.has(user.driver_fare_type)) {
    publicDoc.driver_fare_type = user.driver_fare_type;
  }
  if (user?.driver_fixed_rate !== undefined && user?.driver_fixed_rate !== null && user?.driver_fixed_rate !== '') {
    publicDoc.driver_fixed_rate = sanitizeNumber(user.driver_fixed_rate, 100000);
  }
  if (user?.driver_km_rate !== undefined && user?.driver_km_rate !== null && user?.driver_km_rate !== '') {
    publicDoc.driver_km_rate = sanitizeNumber(user.driver_km_rate, 10000);
  }
  if (typeof user?.driver_accepts_rural === 'boolean') {
    publicDoc.driver_accepts_rural = user.driver_accepts_rural;
  }

  const piiDoc: Record<string, any> = {
    userId: id,
    email: clampString(user?.email, MAX_EMAIL_LEN),
    phone: clampString(user?.phone, MAX_PHONE_LEN),
    driver_cnpj: clampString(user?.driver_cnpj, MAX_CNPJ_LEN),
    driver_pix_key: clampString(user?.driver_pix_key, MAX_PIX_LEN),
    ownerUid: sanitizeId(ownerUid, 'uid'),
  };

  return { id, publicDoc, piiDoc };
}

export function sanitizeRideForFirestore(
  ride: any,
  usersById: Map<string, any>,
  ownerUid: string
) {
  const id = sanitizeId(ride?.id, 'ride');
  const driverId = sanitizeId(ride?.driver, 'usr');
  const passengerIdRaw = ride?.passenger;
  const passengerId =
    typeof passengerIdRaw === 'string' && passengerIdRaw.trim().length > 0
      ? sanitizeId(passengerIdRaw, 'usr')
      : null;

  const driverUser = usersById.get(driverId);
  const passengerUser = passengerId ? usersById.get(passengerId) : undefined;
  const nowIso = new Date().toISOString();

  const statusRaw = String(ride?.status || 'requested');
  const status = VALID_RIDE_STATUS.has(statusRaw) ? statusRaw : 'requested';

  const startedByRaw = String(ride?.started_by || 'passenger');
  const startedBy = VALID_STARTED_BY.has(startedByRaw) ? startedByRaw : 'passenger';

  const rideDoc: Record<string, any> = {
    id,
    driver: driverId,
    passenger: passengerId,
    passenger_anonymous_name:
      typeof ride?.passenger_anonymous_name === 'string'
        ? clampString(ride.passenger_anonymous_name, MAX_NAME_LEN)
        : null,
    origin_address: clampString(ride?.origin_address, MAX_ADDRESS_LEN) || 'Não informado',
    destination_address: clampString(ride?.destination_address, MAX_ADDRESS_LEN) || 'Não informado',
    fare: sanitizeNumber(ride?.fare, 1000000),
    status,
    started_by: startedBy,
    is_negotiated: Boolean(ride?.is_negotiated),
    created: clampString(ride?.created, MAX_DATE_LEN) || nowIso,
    updated: clampString(ride?.updated, MAX_DATE_LEN) || nowIso,
    ownerUid: sanitizeId(ownerUid, 'uid'),
    driverEmail: clampString(driverUser?.email || ride?.driverEmail, MAX_EMAIL_LEN),
    passengerEmail: clampString(passengerUser?.email || ride?.passengerEmail, MAX_EMAIL_LEN),
  };

  if (typeof ride?.scheduled_for === 'string' && ride.scheduled_for.trim().length > 0) {
    rideDoc.scheduled_for = clampString(ride.scheduled_for, MAX_DATE_LEN);
  }
  if (typeof ride?.ride_description === 'string' && ride.ride_description.trim().length > 0) {
    rideDoc.ride_description = clampString(ride.ride_description, MAX_DESCRIPTION_LEN);
  }

  return { id, rideDoc };
}

function userSignature(publicDoc: Record<string, any>, piiDoc: Record<string, any>): string {
  const { ownerUid: _o1, ...pubRest } = publicDoc;
  const { ownerUid: _o2, ...piiRest } = piiDoc;
  return JSON.stringify({ pubRest, piiRest });
}

function rideSignature(rideDoc: Record<string, any>): string {
  const { ownerUid: _o, ...rest } = rideDoc;
  return JSON.stringify(rest);
}

/**
 * Explicit admin action: copies all users (without images) and rides from GitHub/banco.json to Firestore.
 */
export async function mirrorAllUsersAndRidesToFirestore(
  users: any[],
  rides: any[]
): Promise<{ usersSynced: number; ridesSynced: number }> {
  const currentUser = auth.currentUser;
  if (!currentUser?.emailVerified) {
    throw new Error('Faça login com Google verificado no painel para espelhar dados no Firebase.');
  }

  const ownerUid = currentUser.uid;
  const usersById = new Map<string, any>();
  for (const u of users) {
    if (u?.id) usersById.set(sanitizeId(u.id), u);
  }

  // Fetch existing IDs once to preserve immutable createdAt on updates
  let existingUserIds = new Set<string>();
  let existingRideIds = new Set<string>();

  try {
    const existingUsersSnap = await getDocs(query(collection(db, 'users'), limit(200)));
    existingUserIds = new Set(existingUsersSnap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  try {
    const existingRidesSnap = await getDocs(query(collection(db, 'rides'), limit(500)));
    existingRideIds = new Set(existingRidesSnap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rides');
  }

  // Check PII doc existence for existing users so immutable createdAt is preserved on update
  const existingPiiIds = new Set<string>();
  await Promise.all(
    Array.from(existingUserIds).map(async (id) => {
      const piiPath = `users/${id}/private/pii`;
      try {
        const snap = await getDoc(doc(db, 'users', id, 'private', 'pii'));
        if (snap.exists()) {
          existingPiiIds.add(id);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, piiPath);
      }
    })
  );

  // 1. Write Users + Isolated Private PII first (so ride creates satisfy exists(/users/{driver}))
  let userBatch = writeBatch(db);
  let opCount = 0;
  let usersSynced = 0;

  for (const rawUser of users) {
    const { id, publicDoc, piiDoc } = sanitizeUserForFirestore(rawUser, ownerUid);
    const userRef = doc(db, 'users', id);
    const piiRef = doc(db, 'users', id, 'private', 'pii');

    if (existingUserIds.has(id)) {
      const { id: _id, created: _c, ...updatePublic } = publicDoc;
      userBatch.update(userRef, {
        ...updatePublic,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } else {
      userBatch.set(userRef, {
        ...publicDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    }

    if (existingPiiIds.has(id)) {
      const { userId: _uid, ...updatePii } = piiDoc;
      userBatch.update(piiRef, {
        ...updatePii,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } else {
      userBatch.set(piiRef, {
        ...piiDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    }

    lastUserSignatures.set(id, userSignature(publicDoc, piiDoc));
    usersSynced++;
    opCount += 2;

    if (opCount >= 380) {
      try {
        await userBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'users');
      }
      userBatch = writeBatch(db);
      opCount = 0;
    }
  }

  if (opCount > 0) {
    try {
      await userBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users');
    }
  }

  // Note: Ensure any existing PII docs weren't rejected by set({merge:true}) if createdAt existed.
  // Because set({merge:true}) with createdAt: serverTimestamp() would overwrite createdAt on update,
  // we handle PII safely via targeted getDoc/updateDoc in helper below when needed. Let's refine above!
  // Let's check: wait — in full sync, checking existing PII doc per user is bounded (<= 200 users, currently 5).
  // Actually let's do PII cleanly right in the loop? We can't do async getDoc cleanly inside batch loop without doing it before,
  // OR for existingUserIds check piiRef once in parallel before building the batch! Let's keep that rock-solid in upsertUserToFirestore.

  // 2. Write Rides (no images)
  let rideBatch = writeBatch(db);
  let rideOpCount = 0;
  let ridesSynced = 0;

  for (const rawRide of rides) {
    const { id, rideDoc } = sanitizeRideForFirestore(rawRide, usersById, ownerUid);
    if (!usersById.has(rideDoc.driver)) {
      continue;
    }
    const rideRef = doc(db, 'rides', id);

    if (existingRideIds.has(id)) {
      const { id: _id, driver: _drv, created: _c, ...updateRide } = rideDoc;
      rideBatch.update(rideRef, {
        ...updateRide,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } else {
      rideBatch.set(rideRef, {
        ...rideDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    }

    lastRideSignatures.set(id, rideSignature(rideDoc));
    ridesSynced++;
    rideOpCount++;

    if (rideOpCount >= 400) {
      try {
        await rideBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'rides');
      }
      rideBatch = writeBatch(db);
      rideOpCount = 0;
    }
  }

  if (rideOpCount > 0) {
    try {
      await rideBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'rides');
    }
  }

  return { usersSynced, ridesSynced };
}

async function upsertUserToFirestore(user: any, ownerUid: string) {
  const { id, publicDoc, piiDoc } = sanitizeUserForFirestore(user, ownerUid);
  const userPath = `users/${id}`;
  const piiPath = `users/${id}/private/pii`;
  const userRef = doc(db, 'users', id);
  const piiRef = doc(db, 'users', id, 'private', 'pii');

  let userExists = false;
  try {
    const snap = await getDoc(userRef);
    userExists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const admin = isFirebaseMirrorAdmin();

  if (userExists) {
    const { id: _id, created: _c, ownerUid: _owner, ...restPublic } = publicDoc;
    const updatePublic = admin
      ? { ...restPublic, ownerUid }
      : {
          name: restPublic.name,
          updated: restPublic.updated,
          ...(restPublic.driver_status !== undefined ? { driver_status: restPublic.driver_status } : {}),
          ...(restPublic.driver_vehicle_model !== undefined ? { driver_vehicle_model: restPublic.driver_vehicle_model } : {}),
          ...(restPublic.driver_vehicle_plate !== undefined ? { driver_vehicle_plate: restPublic.driver_vehicle_plate } : {}),
          ...(restPublic.driver_fare_type !== undefined ? { driver_fare_type: restPublic.driver_fare_type } : {}),
          ...(restPublic.driver_fixed_rate !== undefined ? { driver_fixed_rate: restPublic.driver_fixed_rate } : {}),
          ...(restPublic.driver_km_rate !== undefined ? { driver_km_rate: restPublic.driver_km_rate } : {}),
          ...(restPublic.driver_accepts_rural !== undefined ? { driver_accepts_rural: restPublic.driver_accepts_rural } : {}),
        };
    try {
      await updateDoc(userRef, {
        ...updatePublic,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  } else {
    try {
      await setDoc(userRef, {
        ...publicDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  let piiExists = false;
  try {
    const piiSnap = await getDoc(piiRef);
    piiExists = piiSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, piiPath);
  }

  if (piiExists) {
    const { userId: _uid, ownerUid: _piiOwner, ...restPii } = piiDoc;
    const updatePii = admin ? { ...restPii, ownerUid } : restPii;
    try {
      await updateDoc(piiRef, {
        ...updatePii,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, piiPath);
    }
  } else {
    try {
      await setDoc(piiRef, {
        ...piiDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, piiPath);
    }
  }

  lastUserSignatures.set(id, userSignature(publicDoc, piiDoc));
}

async function upsertRideToFirestore(ride: any, usersById: Map<string, any>, ownerUid: string) {
  const { id, rideDoc } = sanitizeRideForFirestore(ride, usersById, ownerUid);
  const ridePath = `rides/${id}`;
  const rideRef = doc(db, 'rides', id);

  let rideExists = false;
  try {
    const snap = await getDoc(rideRef);
    rideExists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, ridePath);
  }

  const admin = isFirebaseMirrorAdmin();

  if (rideExists) {
    const { id: _id, driver: _drv, created: _c, ownerUid: _owner, ...restRide } = rideDoc;
    const updateRide = admin
      ? { ...restRide, ownerUid }
      : {
          status: restRide.status,
          updated: restRide.updated,
          ...(restRide.status === 'completed' ? { fare: restRide.fare } : {}),
        };
    try {
      await updateDoc(rideRef, {
        ...updateRide,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, ridePath);
    }
  } else {
    try {
      await setDoc(rideRef, {
        ...rideDoc,
        createdAt: serverTimestamp() as FieldValue,
        updatedAt: serverTimestamp() as FieldValue,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, ridePath);
    }
  }

  lastRideSignatures.set(id, rideSignature(rideDoc));
}

/**
 * Mirrors only changed or newly added users (no images) and rides to Firestore.
 */
export async function mirrorDeltaToFirestore(
  previousData: RawDatabaseShape | null,
  nextData: RawDatabaseShape
): Promise<{ usersSynced: number; ridesSynced: number }> {
  const currentUser = auth.currentUser;
  if (!currentUser?.emailVerified) {
    return { usersSynced: 0, ridesSynced: 0 };
  }

  const ownerUid = currentUser.uid;
  const nextUsers = Array.isArray(nextData?.users) ? nextData.users : [];
  const nextRides = Array.isArray(nextData?.rides) ? nextData.rides : [];

  const prevUsersMap = new Map<string, string>();
  if (Array.isArray(previousData?.users)) {
    for (const u of previousData.users) {
      const { id, publicDoc, piiDoc } = sanitizeUserForFirestore(u, ownerUid);
      prevUsersMap.set(id, userSignature(publicDoc, piiDoc));
    }
  }

  const usersById = new Map<string, any>();
  for (const u of nextUsers) {
    if (u?.id) usersById.set(sanitizeId(u.id), u);
  }

  const prevRidesMap = new Map<string, string>();
  if (Array.isArray(previousData?.rides)) {
    for (const r of previousData.rides) {
      const { id, rideDoc } = sanitizeRideForFirestore(r, usersById, ownerUid);
      prevRidesMap.set(id, rideSignature(rideDoc));
    }
  }

  let usersSynced = 0;
  for (const u of nextUsers) {
    const { id, publicDoc, piiDoc } = sanitizeUserForFirestore(u, ownerUid);
    const sig = userSignature(publicDoc, piiDoc);
    const prevSig = prevUsersMap.get(id) ?? lastUserSignatures.get(id);
    if (sig !== prevSig) {
      await upsertUserToFirestore(u, ownerUid);
      usersSynced++;
    }
  }

  let ridesSynced = 0;
  for (const r of nextRides) {
    const { id, rideDoc } = sanitizeRideForFirestore(r, usersById, ownerUid);
    if (!usersById.has(rideDoc.driver)) continue;
    const sig = rideSignature(rideDoc);
    const prevSig = prevRidesMap.get(id) ?? lastRideSignatures.get(id);
    if (sig !== prevSig) {
      await upsertRideToFirestore(r, usersById, ownerUid);
      ridesSynced++;
    }
  }

  return { usersSynced, ridesSynced };
}

/**
 * Fallback loader: reads mirrored users (+ private PII if permitted) and rides from Firestore.
 * Never loads or stores images in Firestore; preserves in-memory local avatars when available.
 */
export async function fetchDatabaseFromFirestoreFallback(
  localFallbackBase: RawDatabaseShape
): Promise<RawDatabaseShape | null> {
  const currentUser = auth.currentUser;
  if (!currentUser?.emailVerified) {
    return null;
  }

  const admin = isFirebaseMirrorAdmin();
  const userEmail = currentUser.email || '';
  const localUsersById = new Map<string, any>();
  for (const u of localFallbackBase?.users || []) {
    if (u?.id) localUsersById.set(u.id, u);
  }

  // 1. Fetch Users (bounded)
  const fetchedUsers: any[] = [];
  try {
    const usersQuery = admin
      ? query(collection(db, 'users'), limit(100))
      : query(
          collection(db, 'users'),
          where('isDriver', '==', true),
          where('disabled', '==', false),
          limit(100)
        );
    const usersSnap = await getDocs(usersQuery);

    for (const userDoc of usersSnap.docs) {
      const publicData = userDoc.data();
      const localMatch = localUsersById.get(userDoc.id) || {};
      let piiData: Record<string, any> = {};

      if (admin || publicData.ownerUid === currentUser.uid) {
        const piiPath = `users/${userDoc.id}/private/pii`;
        try {
          const piiSnap = await getDoc(doc(db, 'users', userDoc.id, 'private', 'pii'));
          if (piiSnap.exists()) {
            piiData = piiSnap.data();
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, piiPath);
        }
      }

      const mergedUser = {
        ...localMatch,
        ...publicData,
        email: piiData.email ?? localMatch.email ?? '',
        phone: piiData.phone ?? localMatch.phone ?? '',
        driver_cnpj: piiData.driver_cnpj ?? localMatch.driver_cnpj ?? '',
        driver_pix_key: piiData.driver_pix_key ?? localMatch.driver_pix_key ?? '',
        // Avatars never come from Firestore; keep local in-memory avatar if present
        avatar: localMatch.avatar || '',
      };

      const { id, publicDoc, piiDoc } = sanitizeUserForFirestore(mergedUser, currentUser.uid);
      lastUserSignatures.set(id, userSignature(publicDoc, piiDoc));
      fetchedUsers.push(mergedUser);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  // Include non-driver local fallback users if non-admin queried only drivers
  if (!admin && Array.isArray(localFallbackBase?.users)) {
    const fetchedIds = new Set(fetchedUsers.map((u) => u.id));
    for (const u of localFallbackBase.users) {
      if (!fetchedIds.has(u.id)) {
        fetchedUsers.push(u);
      }
    }
  }

  // 2. Fetch Rides (bounded)
  const ridesMap = new Map<string, any>();
  try {
    if (admin) {
      const ridesSnap = await getDocs(query(collection(db, 'rides'), limit(500)));
      for (const rideDoc of ridesSnap.docs) {
        const data = rideDoc.data();
        ridesMap.set(rideDoc.id, data);
      }
    } else if (userEmail) {
      const [driverSnap, passengerSnap] = await Promise.all([
        getDocs(query(collection(db, 'rides'), where('driverEmail', '==', userEmail), limit(200))),
        getDocs(query(collection(db, 'rides'), where('passengerEmail', '==', userEmail), limit(200))),
      ]);
      for (const d of [...driverSnap.docs, ...passengerSnap.docs]) {
        ridesMap.set(d.id, d.data());
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rides');
  }

  const usersById = new Map<string, any>();
  for (const u of fetchedUsers) {
    if (u?.id) usersById.set(sanitizeId(u.id), u);
  }

  const fetchedRides = Array.from(ridesMap.values()).map((r) => {
    const { id, rideDoc } = sanitizeRideForFirestore(r, usersById, currentUser.uid);
    lastRideSignatures.set(id, rideSignature(rideDoc));
    return r;
  });

  if (fetchedUsers.length === 0 && fetchedRides.length === 0) {
    return null;
  }

  return {
    users: fetchedUsers.length > 0 ? fetchedUsers : localFallbackBase.users || [],
    rides: fetchedRides.length > 0 ? fetchedRides : localFallbackBase.rides || [],
    documents: localFallbackBase.documents || [],
    chats: localFallbackBase.chats || [],
    messages: localFallbackBase.messages || [],
    institutional_info: localFallbackBase.institutional_info || {},
  };
}
