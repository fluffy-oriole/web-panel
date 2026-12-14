import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Building as BuildingIcon,
  Car,
  Copy,
  KeyRound,
  Lock,
  LockOpen,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  addApartmentMember,
  addVehicle,
  createAccount,
  createApartment,
  createKey,
  createPanelCode,
  enrollReader,
  getAccounts,
  getApartmentDetail,
  getApartments,
  getBuildings,
  getKeys,
  getParkingSpots,
  getRfidReaders,
  patchKey,
  patchParkingSpot,
} from '../api/access';
import type {
  AccessKey,
  Account,
  ApartmentDetail,
  ApartmentSummary,
  Building as BuildingModel,
  PanelCode,
  ParkingSpot,
  RfidReader,
} from '../api/access';
import { getSocketUrl } from '../api/monitoring';
import styles from './UsersPage.module.css';

type Tab = 'registry' | 'accounts' | 'keys' | 'parking';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

const TABS: Array<{ id: Tab; label: string; icon: typeof BuildingIcon }> = [
  { id: 'registry', label: 'Реестр', icon: BuildingIcon },
  { id: 'accounts', label: 'Аккаунты', icon: Users },
  { id: 'keys', label: 'Ключи и метки', icon: KeyRound },
  { id: 'parking', label: 'Парковка', icon: Car },
];

const ROLE_LABELS: Record<string, string> = {
  resident: 'Жилец',
  concierge: 'Консьерж',
  support: 'Поддержка',
  staff: 'Исполнитель',
  admin: 'Администратор',
  panel: 'Панель',
};

const SPOT_TYPE_LABELS: Record<string, string> = {
  assigned: 'Закреплённое',
  guest: 'Гостевое',
  disabled: 'Для МГН',
  ev: 'Электромобиль',
};

const EMPTY_APARTMENT_FORM = {
  number: '',
  buildingId: '',
  entranceId: '',
  isVirtual: false,
};

const EMPTY_MEMBER_FORM = {
  userId: '',
  login: '',
  password: '',
  name: '',
};

const EMPTY_VEHICLE_FORM = {
  plate: '',
  brand: '',
};

const EMPTY_ACCOUNT_FORM = {
  login: '',
  password: '',
  name: '',
  role: 'resident',
  phone: '',
};

const EMPTY_KEY_FORM = {
  uid: '',
  type: 'rfid',
  userId: '',
};

function readCurrentUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<SessionUser>;
    if (typeof parsed.id !== 'number' || typeof parsed.role !== 'string') {
      return null;
    }

    return {
      id: parsed.id,
      login: String(parsed.login ?? ''),
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Не удалось выполнить действие.';
}

function roleLabel(role: string) {
  return ROLE_LABELS[role] ?? role;
}

function buildingName(buildings: BuildingModel[], buildingId: number) {
  return buildings.find((item) => item.id === buildingId)?.name ?? `Дом #${buildingId}`;
}

function apartmentTitle(apartment: ApartmentSummary, buildings: BuildingModel[]) {
  return `${buildingName(buildings, apartment.building_id)}, кв. ${apartment.number}`;
}

function apartmentOptionLabel(apartment: ApartmentSummary, buildings: BuildingModel[]) {
  return `${apartmentTitle(apartment, buildings)} · ${entranceLabel(apartment, buildings)}`;
}

function entranceLabel(apartment: ApartmentSummary, buildings: BuildingModel[]) {
  if (!apartment.entrance_id) return 'без подъезда';

  for (const building of buildings) {
    const entrance = building.entrances.find((item) => item.id === apartment.entrance_id);
    if (entrance) return `подъезд ${entrance.number}`;
  }

  return 'без подъезда';
}

function sortApartments(items: ApartmentSummary[]) {
  return [...items].sort(
    (a, b) =>
      a.building_id - b.building_id ||
      a.number.localeCompare(b.number, 'ru', { numeric: true }),
  );
}

function UsersPage() {
  const currentUser = useMemo(() => readCurrentUser(), []);
  const isAdmin = currentUser?.role === 'admin';
  const [tab, setTab] = useState<Tab>('registry');

  const [buildings, setBuildings] = useState<BuildingModel[]>([]);
  const [apartments, setApartments] = useState<ApartmentSummary[]>([]);
  const [residents, setResidents] = useState<Account[]>([]);
  const [dictionaryError, setDictionaryError] = useState<string | null>(null);

  const [buildingFilter, setBuildingFilter] = useState('');
  const [apartmentSearch, setApartmentSearch] = useState('');
  const [selectedApartmentId, setSelectedApartmentId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ApartmentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardSaved, setCardSaved] = useState<string | null>(null);

  const [apartmentForm, setApartmentForm] = useState({ ...EMPTY_APARTMENT_FORM });
  const [apartmentSaving, setApartmentSaving] = useState(false);
  const [apartmentError, setApartmentError] = useState<string | null>(null);
  const [apartmentSaved, setApartmentSaved] = useState<string | null>(null);

  const [memberMode, setMemberMode] = useState<'existing' | 'new'>('existing');
  const [memberForm, setMemberForm] = useState({ ...EMPTY_MEMBER_FORM });
  const [memberSaving, setMemberSaving] = useState(false);

  const [vehicleForm, setVehicleForm] = useState({ ...EMPTY_VEHICLE_FORM });
  const [vehicleSaving, setVehicleSaving] = useState(false);

  const [panelCode, setPanelCode] = useState<PanelCode | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelCopied, setPanelCopied] = useState(false);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [accountRole, setAccountRole] = useState('');
  const [accountQueryDraft, setAccountQueryDraft] = useState('');
  const [accountQuery, setAccountQuery] = useState('');
  const [accountForm, setAccountForm] = useState({ ...EMPTY_ACCOUNT_FORM });
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountFormError, setAccountFormError] = useState<string | null>(null);
  const [accountSaved, setAccountSaved] = useState<string | null>(null);

  const [keys, setKeys] = useState<AccessKey[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [keyActionError, setKeyActionError] = useState<string | null>(null);
  const [keyActionSaved, setKeyActionSaved] = useState<string | null>(null);
  const [readers, setReaders] = useState<RfidReader[]>([]);
  const [enrollDeviceId, setEnrollDeviceId] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [enrollStatus, setEnrollStatus] = useState<string | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [keyForm, setKeyForm] = useState({ ...EMPTY_KEY_FORM });
  const [keySaving, setKeySaving] = useState(false);
  const [keyFormError, setKeyFormError] = useState<string | null>(null);
  const [keySaved, setKeySaved] = useState<string | null>(null);

  const [spots, setSpots] = useState<ParkingSpot[]>([]);
  const [spotsLoading, setSpotsLoading] = useState(false);
  const [spotsError, setSpotsError] = useState<string | null>(null);
  const [spotDrafts, setSpotDrafts] = useState<
    Record<string, { type: string; apartmentId: string }>
  >({});
  const [spotSaving, setSpotSaving] = useState<string | null>(null);
  const [spotError, setSpotError] = useState<string | null>(null);
  const [spotSaved, setSpotSaved] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const enrollTimerRef = useRef<number | undefined>(undefined);

  const loadDictionaries = useCallback(async () => {
    setDictionaryError(null);
    const [buildingsResult, apartmentsResult] = await Promise.allSettled([
      getBuildings(),
      getApartments(),
    ]);

    if (buildingsResult.status === 'fulfilled') {
      setBuildings(buildingsResult.value.items);
    } else {
      setDictionaryError(errorText(buildingsResult.reason));
    }

    if (apartmentsResult.status === 'fulfilled') {
      setApartments(sortApartments(apartmentsResult.value.items));
    } else {
      setDictionaryError(errorText(apartmentsResult.reason));
    }
  }, []);

  const loadResidents = useCallback(async () => {
    try {
      const data = await getAccounts({ role: 'resident' });
      setResidents(
        [...data.items].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
      );
    } catch {
      // Список жильцов доступен не всем ролям — формы продолжат работать без него.
      setResidents([]);
    }
  }, []);

  const loadDetail = useCallback(async (apartmentId: number) => {
    setDetailLoading(true);
    setDetailError(null);
    setCardError(null);
    setCardSaved(null);

    try {
      const data = await getApartmentDetail(apartmentId);
      setDetail(data);
    } catch (err) {
      setDetailError(errorText(err));
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDictionaries();
      void loadResidents();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadDictionaries, loadResidents]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (selectedApartmentId === null) {
        setDetail(null);
        return;
      }

      void loadDetail(selectedApartmentId);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [selectedApartmentId, loadDetail]);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError(null);

    try {
      const data = await getAccounts({
        role: accountRole || undefined,
        q: accountQuery || undefined,
      });
      setAccounts(data.items);
    } catch (err) {
      setAccounts([]);
      setAccountsError(errorText(err));
    } finally {
      setAccountsLoading(false);
    }
  }, [accountRole, accountQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tab === 'accounts') {
        void loadAccounts();
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [tab, loadAccounts]);

  const loadKeys = useCallback(async () => {
    setKeysLoading(true);
    setKeysError(null);

    const [keysResult, readersResult] = await Promise.allSettled([
      getKeys(),
      getRfidReaders(),
    ]);

    if (keysResult.status === 'fulfilled') {
      setKeys(keysResult.value.items);
    } else {
      setKeysError(errorText(keysResult.reason));
    }

    if (readersResult.status === 'fulfilled') {
      setReaders(readersResult.value.items);
    }

    setKeysLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tab === 'keys') {
        void loadKeys();
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [tab, loadKeys]);

  const stopEnroll = useCallback(() => {
    window.clearTimeout(enrollTimerRef.current);
    enrollTimerRef.current = undefined;

    if (socketRef.current) {
      socketRef.current.onmessage = null;
      socketRef.current.onerror = null;
      socketRef.current.close();
      socketRef.current = null;
    }

    setEnrolling(false);
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(enrollTimerRef.current);

      if (socketRef.current) {
        socketRef.current.onmessage = null;
        socketRef.current.onerror = null;
        socketRef.current.onclose = null;
        socketRef.current.close();
        socketRef.current = null;
      }
    },
    [],
  );

  const loadSpots = useCallback(async () => {
    setSpotsLoading(true);
    setSpotsError(null);
    setSpotError(null);
    setSpotSaved(null);

    try {
      const data = await getParkingSpots();
      setSpots(data.items);
      setSpotDrafts(
        Object.fromEntries(
          data.items.map((spot) => [
            spot.id,
            {
              type: spot.type,
              apartmentId: spot.apartment_id ? String(spot.apartment_id) : '',
            },
          ]),
        ),
      );
    } catch (err) {
      setSpotsError(errorText(err));
    } finally {
      setSpotsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tab === 'parking') {
        void loadSpots();
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [tab, loadSpots]);

  const filteredApartments = useMemo(() => {
    const term = apartmentSearch.trim().toLowerCase();

    return apartments.filter((apartment) => {
      if (buildingFilter && String(apartment.building_id) !== buildingFilter) {
        return false;
      }
      if (term && !apartment.number.toLowerCase().includes(term)) {
        return false;
      }
      return true;
    });
  }, [apartments, buildingFilter, apartmentSearch]);

  const apartmentEntrances = useMemo(() => {
    const building = buildings.find((item) => String(item.id) === apartmentForm.buildingId);
    return building?.entrances ?? [];
  }, [buildings, apartmentForm.buildingId]);

  const availableResidents = useMemo(() => {
    if (!detail) return residents;

    const memberIds = new Set(detail.residents.map((item) => item.user_id));
    return residents.filter((item) => !memberIds.has(item.id));
  }, [detail, residents]);

  const accountOptions = useMemo(
    () => [...apartments].sort(
      (a, b) =>
        a.building_id - b.building_id ||
        a.number.localeCompare(b.number, 'ru', { numeric: true }),
    ),
    [apartments],
  );

  const handleRefresh = () => {
    void loadDictionaries();
    void loadResidents();

    if (selectedApartmentId !== null) {
      void loadDetail(selectedApartmentId);
    }
    if (tab === 'accounts') {
      void loadAccounts();
    }
    if (tab === 'keys') {
      void loadKeys();
    }
    if (tab === 'parking') {
      void loadSpots();
    }
  };

  async function handleCreateApartment(event: FormEvent) {
    event.preventDefault();
    setApartmentError(null);
    setApartmentSaved(null);

    if (!apartmentForm.number.trim()) {
      setApartmentError('Укажите номер квартиры.');
      return;
    }
    if (!apartmentForm.buildingId) {
      setApartmentError('Выберите дом.');
      return;
    }

    setApartmentSaving(true);

    try {
      const created = await createApartment({
        number: apartmentForm.number.trim(),
        building_id: Number(apartmentForm.buildingId),
        entrance_id: apartmentForm.entranceId
          ? Number(apartmentForm.entranceId)
          : undefined,
        is_virtual: apartmentForm.isVirtual,
      });

      const data = await getApartments();
      setApartments(sortApartments(data.items));
      setSelectedApartmentId(created.id);
      setApartmentForm({ ...EMPTY_APARTMENT_FORM });
      setApartmentSaved('Квартира создана.');
    } catch (err) {
      setApartmentError(errorText(err));
    } finally {
      setApartmentSaving(false);
    }
  }

  async function handleAddMember(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;

    setCardError(null);
    setCardSaved(null);
    setMemberSaving(true);

    try {
      if (memberMode === 'existing') {
        if (!memberForm.userId) {
          throw new Error('Выберите жильца.');
        }
        await addApartmentMember(detail.id, {
          user_id: Number(memberForm.userId),
        });
      } else {
        if (!memberForm.login.trim() || !memberForm.password || !memberForm.name.trim()) {
          throw new Error('Укажите логин, пароль и имя.');
        }
        await addApartmentMember(detail.id, {
          login: memberForm.login.trim(),
          password: memberForm.password,
          name: memberForm.name.trim(),
        });
      }

      setMemberForm({ ...EMPTY_MEMBER_FORM });
      await loadDetail(detail.id);
      await loadResidents();
      setCardSaved('Жилец добавлен в квартиру.');
    } catch (err) {
      setCardError(errorText(err));
    } finally {
      setMemberSaving(false);
    }
  }

  async function handleAddVehicle(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;

    setCardError(null);
    setCardSaved(null);

    if (!vehicleForm.plate.trim()) {
      setCardError('Укажите госномер автомобиля.');
      return;
    }

    setVehicleSaving(true);

    try {
      await addVehicle(detail.id, {
        plate: vehicleForm.plate.trim(),
        brand: vehicleForm.brand.trim() || undefined,
      });
      setVehicleForm({ ...EMPTY_VEHICLE_FORM });
      await loadDetail(detail.id);
      setCardSaved('Автомобиль добавлен.');
    } catch (err) {
      setCardError(errorText(err));
    } finally {
      setVehicleSaving(false);
    }
  }

  async function handlePanelCode() {
    if (!detail) return;

    setPanelError(null);
    setPanelCopied(false);
    setPanelLoading(true);

    try {
      const code = await createPanelCode(detail.id);
      setPanelCode(code);
    } catch (err) {
      setPanelError(errorText(err));
    } finally {
      setPanelLoading(false);
    }
  }

  async function copyPanelCode() {
    if (!panelCode) return;

    try {
      await navigator.clipboard.writeText(panelCode.qr_content);
      setPanelCopied(true);
    } catch {
      setPanelCopied(false);
    }
  }

  function handleAccountSearch(event: FormEvent) {
    event.preventDefault();
    setAccountQuery(accountQueryDraft.trim());
  }

  async function handleCreateAccount(event: FormEvent) {
    event.preventDefault();
    setAccountFormError(null);
    setAccountSaved(null);

    if (!accountForm.login.trim() || !accountForm.password || !accountForm.name.trim()) {
      setAccountFormError('Укажите логин, пароль и имя.');
      return;
    }

    setAccountSaving(true);

    try {
      await createAccount({
        login: accountForm.login.trim(),
        password: accountForm.password,
        name: accountForm.name.trim(),
        role: accountForm.role,
        phone: accountForm.phone.trim() || undefined,
      });
      setAccountForm({ ...EMPTY_ACCOUNT_FORM });
      setAccountSaved('Аккаунт создан.');
      await loadAccounts();
    } catch (err) {
      setAccountFormError(errorText(err));
    } finally {
      setAccountSaving(false);
    }
  }

  async function handleKeyStatus(key: AccessKey) {
    setKeyActionError(null);
    setKeyActionSaved(null);

    const nextStatus = key.status === 'active' ? 'blocked' : 'active';

    try {
      const updated = await patchKey(key.id, nextStatus);
      setKeys((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setKeyActionSaved(
        nextStatus === 'blocked' ? 'Ключ заблокирован.' : 'Ключ разблокирован.',
      );
    } catch (err) {
      setKeyActionError(errorText(err));
    }
  }

  function startEnroll() {
    setEnrollError(null);
    setEnrollStatus(null);

    if (!enrollDeviceId) {
      setEnrollError('Выберите считыватель.');
      return;
    }

    stopEnroll();
    setEnrolling(true);
    setEnrollStatus('Подключаемся к считывателю...');

    const socket = new WebSocket(getSocketUrl());
    socketRef.current = socket;

    enrollTimerRef.current = window.setTimeout(() => {
      setEnrollStatus('Метка не считана. Попробуйте ещё раз.');
      stopEnroll();
    }, 35_000);

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'subscribe', channels: ['access'] }));
      setEnrollStatus('Приложите метку к считывателю...');

      enrollReader(enrollDeviceId, 30).catch((err) => {
        setEnrollError(errorText(err));
        setEnrollStatus(null);
        stopEnroll();
      });
    };

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as {
          type?: string;
          data?: { reader?: string; uid?: string };
        };

        if (
          message.type === 'key.scanned' &&
          message.data?.uid &&
          message.data.reader === enrollDeviceId
        ) {
          const uid = message.data.uid;
          setKeyForm((prev) => ({ ...prev, uid }));
          setEnrollStatus(`Метка считана: ${uid}`);
          stopEnroll();
        }
      } catch {
        // Игнорируем сообщения, которые не смогли разобрать.
      }
    };

    socket.onerror = () => {
      setEnrollError('Не удалось подключиться к WebSocket.');
      setEnrollStatus(null);
      stopEnroll();
    };

    socket.onclose = () => {
      if (socketRef.current === socket) {
        setEnrollError('Соединение закрыто. Попробуйте ещё раз.');
        setEnrollStatus(null);
        stopEnroll();
      }
    };
  }

  async function handleCreateKey(event: FormEvent) {
    event.preventDefault();
    setKeyFormError(null);
    setKeySaved(null);

    if (!keyForm.uid.trim()) {
      setKeyFormError('Укажите UID метки или считайте её у считывателя.');
      return;
    }

    setKeySaving(true);

    try {
      await createKey({
        uid: keyForm.uid.trim(),
        type: keyForm.type,
        user_id: keyForm.userId ? Number(keyForm.userId) : undefined,
      });
      setKeyForm({ ...EMPTY_KEY_FORM, type: keyForm.type });
      setKeySaved('Ключ выдан.');
      await loadKeys();
    } catch (err) {
      setKeyFormError(errorText(err));
    } finally {
      setKeySaving(false);
    }
  }

  async function handleSaveSpot(spot: ParkingSpot) {
    const draft = spotDrafts[spot.id];
    if (!draft) return;

    setSpotError(null);
    setSpotSaved(null);
    setSpotSaving(spot.id);

    try {
      const body: { type?: string; apartment_id?: number } = {};

      if (draft.type !== spot.type) {
        body.type = draft.type;
      }
      if (draft.apartmentId && Number(draft.apartmentId) !== spot.apartment_id) {
        body.apartment_id = Number(draft.apartmentId);
      }

      if (!body.type && !body.apartment_id) {
        setSpotSaved('Изменений нет.');
        return;
      }

      const updated = await patchParkingSpot(spot.id, body);
      setSpots((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSpotDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          type: updated.type,
          apartmentId: updated.apartment_id ? String(updated.apartment_id) : '',
        },
      }));
      setSpotSaved(`Место ${spot.id} сохранено.`);
    } catch (err) {
      setSpotError(errorText(err));
    } finally {
      setSpotSaving(null);
    }
  }

  const occupiedCount = spots.filter((spot) => spot.occupied).length;
  const assignedCount = spots.filter((spot) => spot.type === 'assigned').length;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Жильцы и доступ</h1>
          <p>Реестр домов и квартир, аккаунты, ключи и парковочные места.</p>
        </div>
        <button type="button" className={styles.secondaryButton} onClick={handleRefresh}>
          <RefreshCw size={18} />
          Обновить
        </button>
      </div>

      {!isAdmin && (
        <div className={styles.info}>
          <Lock size={18} />
          <span>
            Формы доступны всем ролям, но часть действий API разрешает только
            администратору. При сохранении может появиться ошибка «Недостаточно прав».
          </span>
        </div>
      )}

      {dictionaryError && <div className={styles.error}>{dictionaryError}</div>}

      <div className={styles.tabs}>
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
              onClick={() => setTab(item.id)}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'registry' && (
        <>
          <div className={styles.registryGrid}>
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>
                    <BuildingIcon size={18} />
                  </span>
                  <h2>Дома и квартиры</h2>
                </div>
              </div>

              <div className={styles.buildingChips}>
                {buildings.map((building) => (
                  <div key={building.id} className={styles.buildingChip}>
                    <strong>{building.name}</strong>
                    <span>
                      {building.entrances.length} подъезда ·{' '}
                      {apartments.filter((item) => item.building_id === building.id).length} кв.
                    </span>
                  </div>
                ))}
              </div>

              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Дом</span>
                  <select
                    className={styles.select}
                    value={buildingFilter}
                    onChange={(event) => setBuildingFilter(event.target.value)}
                  >
                    <option value="">Все дома</option>
                    {buildings.map((building) => (
                      <option key={building.id} value={building.id}>
                        {building.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.field}>
                  <span>Поиск по номеру</span>
                  <input
                    className={styles.input}
                    value={apartmentSearch}
                    placeholder="Например, 12"
                    onChange={(event) => setApartmentSearch(event.target.value)}
                  />
                </label>
              </div>

              <p className={styles.muted}>Показано квартир: {filteredApartments.length}</p>

              {filteredApartments.length === 0 ? (
                <p className={styles.hint}>Квартиры не найдены.</p>
              ) : (
                <div className={styles.apartmentList}>
                  {filteredApartments.map((apartment) => (
                    <button
                      key={apartment.id}
                      type="button"
                      className={`${styles.apartmentItem} ${
                        selectedApartmentId === apartment.id ? styles.apartmentItemActive : ''
                      }`}
                      onClick={() => setSelectedApartmentId(apartment.id)}
                    >
                      <span className={styles.apartmentName}>
                        {apartmentTitle(apartment, buildings)}
                      </span>
                      <span className={styles.apartmentMeta}>
                        {entranceLabel(apartment, buildings)} ·{' '}
                        {apartment.is_virtual ? 'виртуальная' : 'настоящая'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>
                    <Users size={18} />
                  </span>
                  <h2>Карточка квартиры</h2>
                </div>
              </div>

              {selectedApartmentId === null && (
                <p className={styles.hint}>Выберите квартиру в списке слева.</p>
              )}

              {detailLoading && <p className={styles.muted}>Загрузка карточки...</p>}
              {detailError && <div className={styles.error}>{detailError}</div>}

              {detail && !detailLoading && (
                <>
                  <div className={styles.detailTitle}>
                    <h3>{apartmentTitle(detail, buildings)}</h3>
                    {detail.is_virtual && (
                      <span className={styles.badgeVirtual}>Виртуальная</span>
                    )}
                  </div>
                  <p className={styles.hint}>
                    {entranceLabel(detail, buildings)} · парковка:{' '}
                    {detail.parking_spots.length > 0
                      ? detail.parking_spots.join(', ')
                      : 'не закреплена'}
                  </p>

                  {cardError && <div className={styles.error}>{cardError}</div>}
                  {cardSaved && <div className={styles.success}>{cardSaved}</div>}

                  <h4 className={styles.subTitle}>Жильцы</h4>
                  {detail.residents.length === 0 ? (
                    <p className={styles.muted}>Жильцов нет.</p>
                  ) : (
                    <div className={styles.residentList}>
                      {detail.residents.map((resident) => (
                        <div key={resident.user_id} className={styles.residentRow}>
                          <strong>{resident.name}</strong>
                          <span className={styles.muted}>
                            {resident.role === 'owner' ? 'Владелец' : 'Член семьи'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <form className={styles.inlineForm} onSubmit={handleAddMember}>
                    <div className={styles.formGrid}>
                      <label className={styles.field}>
                        <span>Добавить жильца</span>
                        <select
                          className={styles.select}
                          value={memberMode}
                          onChange={(event) =>
                            setMemberMode(event.target.value as 'existing' | 'new')
                          }
                        >
                          <option value="existing">Существующий жилец</option>
                          <option value="new">Новый аккаунт</option>
                        </select>
                      </label>

                      {memberMode === 'existing' ? (
                        <label className={styles.field}>
                          <span>Жилец</span>
                          <select
                            className={styles.select}
                            value={memberForm.userId}
                            onChange={(event) =>
                              setMemberForm({ ...memberForm, userId: event.target.value })
                            }
                          >
                            <option value="">Выберите жильца</option>
                            {availableResidents.map((resident) => (
                              <option key={resident.id} value={resident.id}>
                                {resident.name} ({resident.login})
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <>
                          <label className={styles.field}>
                            <span>Логин</span>
                            <input
                              className={styles.input}
                              value={memberForm.login}
                              onChange={(event) =>
                                setMemberForm({ ...memberForm, login: event.target.value })
                              }
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Пароль</span>
                            <input
                              type="password"
                              className={styles.input}
                              value={memberForm.password}
                              onChange={(event) =>
                                setMemberForm({ ...memberForm, password: event.target.value })
                              }
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Имя</span>
                            <input
                              className={styles.input}
                              value={memberForm.name}
                              onChange={(event) =>
                                setMemberForm({ ...memberForm, name: event.target.value })
                              }
                            />
                          </label>
                        </>
                      )}
                    </div>

                    {memberMode === 'existing' && availableResidents.length === 0 && (
                      <p className={styles.hint}>
                        Список жильцов недоступен для вашей роли или все уже добавлены —
                        создайте новый аккаунт.
                      </p>
                    )}

                    <button
                      type="submit"
                      className={styles.primaryButton}
                      disabled={memberSaving}
                    >
                      <UserPlus size={16} />
                      {memberSaving ? 'Добавление...' : 'Добавить'}
                    </button>
                  </form>

                  <h4 className={styles.subTitle}>Автомобили</h4>
                  {detail.vehicles.length === 0 ? (
                    <p className={styles.muted}>Автомобилей нет.</p>
                  ) : (
                    <div className={styles.residentList}>
                      {detail.vehicles.map((vehicle) => (
                        <div key={vehicle.id} className={styles.residentRow}>
                          <strong>{vehicle.plate}</strong>
                          <span className={styles.muted}>{vehicle.brand || '—'}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <form className={styles.inlineForm} onSubmit={handleAddVehicle}>
                    <div className={styles.formGrid}>
                      <label className={styles.field}>
                        <span>Госномер</span>
                        <input
                          className={styles.input}
                          value={vehicleForm.plate}
                          placeholder="А123ВС777"
                          onChange={(event) =>
                            setVehicleForm({ ...vehicleForm, plate: event.target.value })
                          }
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Марка</span>
                        <input
                          className={styles.input}
                          value={vehicleForm.brand}
                          placeholder="Kia Rio"
                          onChange={(event) =>
                            setVehicleForm({ ...vehicleForm, brand: event.target.value })
                          }
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      className={styles.secondaryButton}
                      disabled={vehicleSaving}
                    >
                      <Car size={16} />
                      {vehicleSaving ? 'Добавление...' : 'Добавить авто'}
                    </button>
                  </form>

                  <div className={styles.panelBlock}>
                    <div>
                      <h4 className={styles.subTitle}>Настенная панель</h4>
                      <p className={styles.hint}>
                        Создайте QR-код и отсканируйте его панелью в этой квартире.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handlePanelCode()}
                      disabled={panelLoading}
                    >
                      <QrCode size={16} />
                      {panelLoading ? 'Создание...' : 'QR-код панели'}
                    </button>
                  </div>
                  {panelError && <div className={styles.error}>{panelError}</div>}
                </>
              )}
            </section>
          </div>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <Plus size={18} />
                </span>
                <h2>Новая квартира</h2>
              </div>
            </div>

            <form className={styles.form} onSubmit={handleCreateApartment}>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Номер квартиры</span>
                  <input
                    className={styles.input}
                    value={apartmentForm.number}
                    placeholder="Например, 41"
                    onChange={(event) =>
                      setApartmentForm({ ...apartmentForm, number: event.target.value })
                    }
                  />
                </label>

                <label className={styles.field}>
                  <span>Дом</span>
                  <select
                    className={styles.select}
                    value={apartmentForm.buildingId}
                    onChange={(event) =>
                      setApartmentForm({
                        ...apartmentForm,
                        buildingId: event.target.value,
                        entranceId: '',
                      })
                    }
                  >
                    <option value="">Выберите дом</option>
                    {buildings.map((building) => (
                      <option key={building.id} value={building.id}>
                        {building.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.field}>
                  <span>Подъезд</span>
                  <select
                    className={styles.select}
                    value={apartmentForm.entranceId}
                    onChange={(event) =>
                      setApartmentForm({ ...apartmentForm, entranceId: event.target.value })
                    }
                    disabled={apartmentEntrances.length === 0}
                  >
                    <option value="">Без подъезда</option>
                    {apartmentEntrances.map((entrance) => (
                      <option key={entrance.id} value={entrance.id}>
                        Подъезд {entrance.number}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={apartmentForm.isVirtual}
                  onChange={(event) =>
                    setApartmentForm({ ...apartmentForm, isVirtual: event.target.checked })
                  }
                />
                Виртуальная квартира
              </label>

              {apartmentError && <div className={styles.error}>{apartmentError}</div>}
              {apartmentSaved && <div className={styles.success}>{apartmentSaved}</div>}

              <button
                type="submit"
                className={styles.primaryButton}
                disabled={apartmentSaving}
              >
                <Plus size={16} />
                {apartmentSaving ? 'Создание...' : 'Создать квартиру'}
              </button>
            </form>
          </section>
        </>
      )}

      {tab === 'accounts' && (
        <div className={styles.grid}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <Users size={18} />
                </span>
                <h2>Аккаунты</h2>
              </div>
            </div>

            <form className={styles.filterForm} onSubmit={handleAccountSearch}>
              <label className={styles.field}>
                <span>Роль</span>
                <select
                  className={styles.select}
                  value={accountRole}
                  onChange={(event) => setAccountRole(event.target.value)}
                >
                  <option value="">Все роли</option>
                  {Object.entries(ROLE_LABELS)
                    .filter(([role]) => role !== 'panel')
                    .map(([role, label]) => (
                      <option key={role} value={role}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>

              <label className={styles.field}>
                <span>Поиск</span>
                <input
                  className={styles.input}
                  value={accountQueryDraft}
                  placeholder="Имя или логин"
                  onChange={(event) => setAccountQueryDraft(event.target.value)}
                />
              </label>

              <button type="submit" className={styles.secondaryButton}>
                <Search size={16} />
                Найти
              </button>
            </form>

            {accountsError && <div className={styles.error}>{accountsError}</div>}

            {accountsLoading ? (
              <p className={styles.muted}>Загрузка аккаунтов...</p>
            ) : accounts.length === 0 ? (
              <p className={styles.hint}>Аккаунты не найдены.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Имя</th>
                      <th>Логин</th>
                      <th>Роль</th>
                      <th>Телефон</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((account) => (
                      <tr key={account.id}>
                        <td>{account.name}</td>
                        <td>{account.login}</td>
                        <td>{roleLabel(account.role)}</td>
                        <td>{account.phone || '—'}</td>
                        <td>
                          <span
                            className={
                              account.is_blocked ? styles.badgeBlocked : styles.badgeActive
                            }
                          >
                            {account.is_blocked ? 'Заблокирован' : 'Активен'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <UserPlus size={18} />
                </span>
                <h2>Новый аккаунт</h2>
              </div>
            </div>

            <form className={styles.form} onSubmit={handleCreateAccount}>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Логин</span>
                  <input
                    className={styles.input}
                    value={accountForm.login}
                    onChange={(event) =>
                      setAccountForm({ ...accountForm, login: event.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>Пароль</span>
                  <input
                    type="password"
                    className={styles.input}
                    value={accountForm.password}
                    onChange={(event) =>
                      setAccountForm({ ...accountForm, password: event.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>Имя</span>
                  <input
                    className={styles.input}
                    value={accountForm.name}
                    onChange={(event) =>
                      setAccountForm({ ...accountForm, name: event.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>Роль</span>
                  <select
                    className={styles.select}
                    value={accountForm.role}
                    onChange={(event) =>
                      setAccountForm({ ...accountForm, role: event.target.value })
                    }
                  >
                    <option value="resident">Жилец</option>
                    <option value="concierge">Консьерж</option>
                    <option value="support">Оператор поддержки</option>
                    <option value="staff">Исполнитель</option>
                    <option value="admin">Администратор</option>
                  </select>
                </label>
                <label className={styles.field}>
                  <span>Телефон</span>
                  <input
                    className={styles.input}
                    value={accountForm.phone}
                    placeholder="+7 900 000-00-00"
                    onChange={(event) =>
                      setAccountForm({ ...accountForm, phone: event.target.value })
                    }
                  />
                </label>
              </div>

              {accountFormError && <div className={styles.error}>{accountFormError}</div>}
              {accountSaved && <div className={styles.success}>{accountSaved}</div>}

              <button
                type="submit"
                className={styles.primaryButton}
                disabled={accountSaving}
              >
                <UserPlus size={16} />
                {accountSaving ? 'Создание...' : 'Создать аккаунт'}
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'keys' && (
        <div className={styles.grid}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <KeyRound size={18} />
                </span>
                <h2>Ключи и метки</h2>
              </div>
            </div>

            {keyActionError && <div className={styles.error}>{keyActionError}</div>}
            {keyActionSaved && <div className={styles.success}>{keyActionSaved}</div>}
            {keysError && <div className={styles.error}>{keysError}</div>}

            {keysLoading ? (
              <p className={styles.muted}>Загрузка ключей...</p>
            ) : keys.length === 0 ? (
              <p className={styles.hint}>Ключей пока нет.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>UID</th>
                      <th>Тип</th>
                      <th>Владелец</th>
                      <th>Статус</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map((key) => {
                      const owner = residents.find((item) => item.id === key.user_id);
                      return (
                        <tr key={key.id}>
                          <td className={styles.mono}>{key.uid}</td>
                          <td>{key.type === 'car' ? 'Метка авто' : 'RFID-ключ'}</td>
                          <td>
                            {owner?.name ||
                              (key.user_id ? `Пользователь #${key.user_id}` : '—')}
                          </td>
                          <td>
                            <span
                              className={
                                key.status === 'active'
                                  ? styles.badgeActive
                                  : styles.badgeBlocked
                              }
                            >
                              {key.status === 'active' ? 'Активен' : 'Заблокирован'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={
                                key.status === 'active'
                                  ? styles.dangerButton
                                  : styles.secondaryButton
                              }
                              onClick={() => void handleKeyStatus(key)}
                            >
                              {key.status === 'active' ? (
                                <Lock size={14} />
                              ) : (
                                <LockOpen size={14} />
                              )}
                              {key.status === 'active' ? 'Заблокировать' : 'Разблокировать'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <ScanLine size={18} />
                </span>
                <h2>Выдать ключ</h2>
              </div>
            </div>

            <div className={styles.enrollBox}>
              <h4 className={styles.subTitle}>Считать метку</h4>
              <p className={styles.hint}>
                Нажмите «Ждать метку» и приложите ключ или метку к выбранному
                считывателю. UID появится в форме ниже.
              </p>

              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Считыватель</span>
                  <select
                    className={styles.select}
                    value={enrollDeviceId}
                    onChange={(event) => setEnrollDeviceId(event.target.value)}
                  >
                    <option value="">Выберите считыватель</option>
                    {readers.map((reader) => (
                      <option key={reader.id} value={reader.id}>
                        {reader.name} ({reader.id})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={styles.enrollActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={startEnroll}
                  disabled={enrolling}
                >
                  <ScanLine size={16} />
                  {enrolling ? 'Ожидание метки...' : 'Ждать метку'}
                </button>
                {enrolling && (
                  <button
                    type="button"
                    className={styles.dangerButton}
                    onClick={stopEnroll}
                  >
                    <X size={14} />
                    Остановить
                  </button>
                )}
              </div>

              {enrollStatus && <p className={styles.hint}>{enrollStatus}</p>}
              {enrollError && <div className={styles.error}>{enrollError}</div>}
            </div>

            <form className={styles.form} onSubmit={handleCreateKey}>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>UID метки</span>
                  <input
                    className={`${styles.input} ${styles.mono}`}
                    value={keyForm.uid}
                    placeholder="04A1B2C3"
                    onChange={(event) =>
                      setKeyForm({ ...keyForm, uid: event.target.value })
                    }
                  />
                </label>

                <label className={styles.field}>
                  <span>Тип</span>
                  <select
                    className={styles.select}
                    value={keyForm.type}
                    onChange={(event) =>
                      setKeyForm({ ...keyForm, type: event.target.value })
                    }
                  >
                    <option value="rfid">RFID-ключ</option>
                    <option value="car">Метка авто</option>
                  </select>
                </label>

                <label className={styles.field}>
                  <span>Жилец</span>
                  <select
                    className={styles.select}
                    value={keyForm.userId}
                    onChange={(event) =>
                      setKeyForm({ ...keyForm, userId: event.target.value })
                    }
                    disabled={residents.length === 0}
                  >
                    <option value="">Без привязки</option>
                    {residents.map((resident) => (
                      <option key={resident.id} value={resident.id}>
                        {resident.name} ({resident.login})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {keyFormError && <div className={styles.error}>{keyFormError}</div>}
              {keySaved && <div className={styles.success}>{keySaved}</div>}

              <button
                type="submit"
                className={styles.primaryButton}
                disabled={keySaving}
              >
                <KeyRound size={16} />
                {keySaving ? 'Выдача...' : 'Выдать ключ'}
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'parking' && (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span>Всего мест</span>
              <strong>{spots.length}</strong>
            </div>
            <div className={styles.statCard}>
              <span>Занято сейчас</span>
              <strong>{occupiedCount}</strong>
            </div>
            <div className={styles.statCard}>
              <span>Свободно</span>
              <strong>{spots.length - occupiedCount}</strong>
            </div>
            <div className={styles.statCard}>
              <span>Закреплено за квартирами</span>
              <strong>{assignedCount}</strong>
            </div>
          </div>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <Car size={18} />
                </span>
                <h2>Парковочные места</h2>
              </div>
            </div>

            <p className={styles.hint}>
              Закрепление места за квартирой и тип места. Занятость приходит от
              датчиков парковки.
            </p>

            {spotsError && <div className={styles.error}>{spotsError}</div>}
            {spotError && <div className={styles.error}>{spotError}</div>}
            {spotSaved && <div className={styles.success}>{spotSaved}</div>}

            {spotsLoading ? (
              <p className={styles.muted}>Загрузка парковки...</p>
            ) : spots.length === 0 ? (
              <p className={styles.hint}>Парковочных мест нет.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Место</th>
                      <th>Тип</th>
                      <th>Квартира</th>
                      <th>Занятость</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {spots.map((spot) => {
                      const draft = spotDrafts[spot.id] ?? {
                        type: spot.type,
                        apartmentId: spot.apartment_id
                          ? String(spot.apartment_id)
                          : '',
                      };

                      return (
                        <tr key={spot.id}>
                          <td className={styles.mono}>{spot.id}</td>
                          <td>
                            <select
                              className={styles.select}
                              value={draft.type}
                              onChange={(event) =>
                                setSpotDrafts((prev) => ({
                                  ...prev,
                                  [spot.id]: { ...draft, type: event.target.value },
                                }))
                              }
                            >
                              {Object.entries(SPOT_TYPE_LABELS).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <select
                              className={styles.select}
                              value={draft.apartmentId}
                              onChange={(event) =>
                                setSpotDrafts((prev) => ({
                                  ...prev,
                                  [spot.id]: { ...draft, apartmentId: event.target.value },
                                }))
                              }
                            >
                              <option value="">Не закреплено</option>
                              {accountOptions.map((apartment) => (
                                <option key={apartment.id} value={apartment.id}>
                                  {apartmentOptionLabel(apartment, buildings)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <span
                              className={
                                spot.occupied ? styles.badgeBlocked : styles.badgeActive
                              }
                            >
                              {spot.occupied ? 'Занято' : 'Свободно'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              onClick={() => void handleSaveSpot(spot)}
                              disabled={spotSaving === spot.id}
                            >
                              {spotSaving === spot.id ? '...' : 'Сохранить'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {panelCode && (
        <div
          className={styles.modalOverlay}
          role="presentation"
          onClick={() => setPanelCode(null)}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="QR-код панели"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3>QR-код панели</h3>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setPanelCode(null)}
                aria-label="Закрыть"
              >
                <X size={18} />
              </button>
            </div>

            <p className={styles.hint}>
              Код действует {Math.round(panelCode.expires_in / 60)} мин. Отсканируйте
              его панелью в этой квартире.
            </p>

            <div className={styles.qrBox}>
              <QRCodeSVG value={panelCode.qr_content} size={190} />
            </div>

            <div className={styles.codeValue}>{panelCode.code}</div>
            <p className={`${styles.hint} ${styles.mono}`}>{panelCode.qr_content}</p>

            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void copyPanelCode()}
            >
              <Copy size={16} />
              {panelCopied ? 'Скопировано' : 'Скопировать содержимое'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default UsersPage;
