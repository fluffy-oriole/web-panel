import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BarChart3,
  Download,
  Gauge,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  RefreshCw,
  Trash2,
  UserX,
} from 'lucide-react';
import {
  createAnnouncement,
  deleteMessage,
  downloadMetersCsv,
  getAnalytics,
  getAnnouncementReads,
  getAnnouncements,
  getApartments,
  getBuildings,
  getChatMessages,
  getHouseChat,
  getMeterReadings,
  getResidents,
  muteResident,
  pinMessage,
  unmuteResident,
} from '../api/reports';
import type {
  Analytics,
  Announcement,
  Apartment,
  Building,
  ChatMessage,
  HouseChat,
  MeterSeries,
  Resident,
} from '../api/reports';
import styles from './ReportsPage.module.css';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

type AnnouncementForm = {
  title: string;
  text: string;
  scope: string;
  target_id: string;
  priority: string;
};

type MeterFilter = {
  from: string;
  to: string;
  bucket: string;
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  new: 'Новая',
  assigned: 'Назначена',
  in_progress: 'В работе',
  done: 'Выполнена',
  closed: 'Закрыта',
  cancelled: 'Отменена',
};

const RESOURCE_LABELS: Record<string, { title: string; unit: string }> = {
  water: { title: 'Вода', unit: 'м³' },
  power: { title: 'Электроэнергия', unit: 'кВт·ч' },
};

const EMPTY_ANNOUNCEMENT_FORM: AnnouncementForm = {
  title: '',
  text: '',
  scope: 'all',
  target_id: '',
  priority: 'normal',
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

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function toDateInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function defaultMeterFilter(): MeterFilter {
  const today = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);

  return {
    from: toDateInput(from),
    to: toDateInput(today),
    bucket: 'day',
  };
}

function defaultMuteUntil() {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  return `${toDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU');
}

function formatNumber(value: number) {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
}

function requestStatusLabel(status: string) {
  return REQUEST_STATUS_LABELS[status] ?? status;
}

function resourceTitle(kind: string) {
  return RESOURCE_LABELS[kind]?.title ?? kind;
}

function resourceUnit(kind: string) {
  return RESOURCE_LABELS[kind]?.unit ?? '';
}

function scopeLabel(announcement: Announcement, buildings: Building[]) {
  if (announcement.scope === 'all') return 'Всем жильцам';

  if (announcement.scope === 'building') {
    const building = buildings.find((item) => item.id === announcement.target_id);
    return building ? `Дом: ${building.name}` : `Дом #${announcement.target_id}`;
  }

  if (announcement.scope === 'entrance') {
    for (const building of buildings) {
      const entrance = building.entrances.find((item) => item.id === announcement.target_id);
      if (entrance) return `Подъезд ${entrance.number}, ${building.name}`;
    }
    return `Подъезд #${announcement.target_id}`;
  }

  return announcement.scope;
}

function authorName(message: ChatMessage, chat: HouseChat | null) {
  if (message.author_id === null) return 'Система';
  const member = chat?.members.find((item) => item.user_id === message.author_id);
  return member?.name || `Пользователь #${message.author_id}`;
}

function ReportsPage() {
  const currentUser = useMemo(() => readCurrentUser(), []);
  const isAdmin = currentUser?.role === 'admin';

  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [readCounts, setReadCounts] = useState<Record<number, number>>({});
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);

  const [announcementForm, setAnnouncementForm] =
    useState<AnnouncementForm>(EMPTY_ANNOUNCEMENT_FORM);
  const [announcementSaving, setAnnouncementSaving] = useState(false);
  const [announcementFormError, setAnnouncementFormError] = useState<string | null>(null);
  const [announcementSaved, setAnnouncementSaved] = useState<string | null>(null);

  const [buildings, setBuildings] = useState<Building[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [dictionaryError, setDictionaryError] = useState<string | null>(null);

  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [chat, setChat] = useState<HouseChat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatActionError, setChatActionError] = useState<string | null>(null);
  const [chatActionSaved, setChatActionSaved] = useState<string | null>(null);
  const [muteUserId, setMuteUserId] = useState('');
  const [muteUntil, setMuteUntil] = useState(defaultMuteUntil);

  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [meterDraft, setMeterDraft] = useState<MeterFilter>(defaultMeterFilter);
  const [meterFilter, setMeterFilter] = useState<MeterFilter>(defaultMeterFilter);
  const [meterItems, setMeterItems] = useState<MeterSeries[]>([]);
  const [meterLoading, setMeterLoading] = useState(false);
  const [meterError, setMeterError] = useState<string | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(null);

    try {
      const data = await getAnalytics(analyticsDays);
      setAnalytics(data);
    } catch (err) {
      setAnalyticsError(errorText(err));
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsDays]);

  const loadAnnouncements = useCallback(async () => {
    setAnnouncementsLoading(true);
    setAnnouncementsError(null);

    try {
      const data = await getAnnouncements();
      setAnnouncements(data.items);

      const reads = await Promise.allSettled(
        data.items.map((item) => getAnnouncementReads(item.id)),
      );

      const counts: Record<number, number> = {};
      reads.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          counts[data.items[index].id] = result.value.count;
        }
      });
      setReadCounts(counts);
    } catch (err) {
      setAnnouncementsError(errorText(err));
    } finally {
      setAnnouncementsLoading(false);
    }
  }, []);

  const loadDictionaries = useCallback(async () => {
    setDictionaryError(null);

    const [buildingsResult, apartmentsResult, residentsResult] = await Promise.allSettled([
      getBuildings(),
      isAdmin ? getApartments() : Promise.resolve({ items: [], next_cursor: null }),
      isAdmin ? getResidents() : Promise.resolve({ items: [], next_cursor: null }),
    ]);

    const errors: string[] = [];

    if (buildingsResult.status === 'fulfilled') {
      setBuildings(buildingsResult.value.items);
    } else {
      errors.push(`Дома: ${errorText(buildingsResult.reason)}`);
    }

    if (apartmentsResult.status === 'fulfilled') {
      setApartments(apartmentsResult.value.items);
    } else {
      errors.push(`Квартиры: ${errorText(apartmentsResult.reason)}`);
    }

    if (residentsResult.status === 'fulfilled') {
      setResidents(residentsResult.value.items);
    } else {
      errors.push(`Жильцы: ${errorText(residentsResult.reason)}`);
    }

    setDictionaryError(errors.length > 0 ? errors.join(' ') : null);
  }, [isAdmin]);

  const loadChat = useCallback(async () => {
    if (!selectedBuildingId) return;

    setChatLoading(true);
    setChatError(null);
    setChat(null);
    setMessages([]);

    try {
      const houseChat = await getHouseChat(Number(selectedBuildingId));
      setChat(houseChat);
      const data = await getChatMessages(houseChat.chat_id);
      setMessages(data.items);
    } catch (err) {
      setChatError(errorText(err));
    } finally {
      setChatLoading(false);
    }
  }, [selectedBuildingId]);

  const loadMeters = useCallback(async () => {
    setMeterLoading(true);
    setMeterError(null);

    try {
      const data = await getMeterReadings({
        frm: `${meterFilter.from}T00:00:00`,
        to: `${meterFilter.to}T23:59:59`,
        bucket: meterFilter.bucket,
      });
      setMeterItems(data.items);
    } catch (err) {
      setMeterError(errorText(err));
    } finally {
      setMeterLoading(false);
    }
  }, [meterFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnalytics();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAnalytics]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnnouncements();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAnnouncements]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDictionaries();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadDictionaries]);

  useEffect(() => {
    if (!isAdmin) return;

    const timer = window.setTimeout(() => {
      void loadMeters();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isAdmin, loadMeters]);

  useEffect(() => {
    if (!isAdmin || !selectedBuildingId) return;

    const timer = window.setTimeout(() => {
      void loadChat();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isAdmin, selectedBuildingId, loadChat]);

  useEffect(() => {
    if (!isAdmin || selectedBuildingId || buildings.length === 0) return;

    const timer = window.setTimeout(() => {
      setSelectedBuildingId(String(buildings[0].id));
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isAdmin, selectedBuildingId, buildings]);

  const meterRows = useMemo(() => {
    const numbers = new Map(apartments.map((item) => [item.id, item.number]));
    const buildingNames = new Map(buildings.map((item) => [item.id, item.name]));
    const buildingIds = new Map(apartments.map((item) => [item.id, item.building_id]));

    return meterItems
      .map((series) => {
        const first = series.points[0] ?? null;
        const last = series.points[series.points.length - 1] ?? null;
        const usage =
          first && last && series.points.length > 1
            ? Math.max(0, last.total - first.total)
            : null;
        const number = numbers.get(series.apartment_id);
        const buildingId = buildingIds.get(series.apartment_id);
        const buildingName = buildingId ? buildingNames.get(buildingId) : undefined;

        return {
          apartmentId: series.apartment_id,
          apartment: number
            ? `${buildingName ? `${buildingName}, ` : ''}кв. ${number}`
            : `#${series.apartment_id}`,
          kind: series.kind,
          first,
          last,
          usage,
        };
      })
      .sort(
        (a, b) =>
          a.apartment.localeCompare(b.apartment, 'ru', { numeric: true }) ||
          a.kind.localeCompare(b.kind),
      );
  }, [meterItems, apartments, buildings]);

  const handleRefresh = () => {
    void loadAnalytics();
    void loadAnnouncements();

    if (isAdmin) {
      void loadDictionaries();
      void loadChat();
      void loadMeters();
    }
  };

  const handleAnnouncementSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!announcementForm.title.trim()) {
      setAnnouncementFormError('Укажите заголовок объявления.');
      return;
    }

    if (!announcementForm.text.trim()) {
      setAnnouncementFormError('Введите текст объявления.');
      return;
    }

    const needsTarget = announcementForm.scope !== 'all';
    if (needsTarget && !announcementForm.target_id) {
      setAnnouncementFormError('Выберите дом или подъезд.');
      return;
    }

    setAnnouncementSaving(true);
    setAnnouncementFormError(null);
    setAnnouncementSaved(null);

    try {
      await createAnnouncement({
        title: announcementForm.title.trim(),
        text: announcementForm.text.trim(),
        scope: announcementForm.scope,
        target_id: needsTarget ? Number(announcementForm.target_id) : undefined,
        priority: announcementForm.priority,
      });

      setAnnouncementForm(EMPTY_ANNOUNCEMENT_FORM);
      setAnnouncementSaved('Объявление опубликовано.');
      void loadAnnouncements();
    } catch (err) {
      setAnnouncementFormError(errorText(err));
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const handlePin = async (messageId: number) => {
    if (!chat) return;

    setChatActionError(null);
    setChatActionSaved(null);

    try {
      await pinMessage(chat.chat_id, messageId);
      setChatActionSaved('Сообщение закреплено.');
      void loadChat();
    } catch (err) {
      setChatActionError(errorText(err));
    }
  };

  const handleDelete = async (messageId: number) => {
    if (!chat) return;
    if (!window.confirm('Удалить это сообщение из чата дома?')) return;

    setChatActionError(null);
    setChatActionSaved(null);

    try {
      await deleteMessage(chat.chat_id, messageId);
      setChatActionSaved('Сообщение удалено.');
      void loadChat();
    } catch (err) {
      setChatActionError(errorText(err));
    }
  };

  const handleMute = async (event: FormEvent) => {
    event.preventDefault();
    if (!chat) return;

    if (!muteUserId) {
      setChatActionError('Выберите жильца.');
      return;
    }

    const until = new Date(muteUntil);
    if (Number.isNaN(until.getTime()) || until <= new Date()) {
      setChatActionError('Укажите будущую дату окончания ограничения.');
      return;
    }

    setChatActionError(null);
    setChatActionSaved(null);

    try {
      await muteResident(chat.chat_id, Number(muteUserId), until.toISOString());
      setChatActionSaved('Жилец временно ограничен в чате.');
    } catch (err) {
      setChatActionError(errorText(err));
    }
  };

  const handleUnmute = async () => {
    if (!chat) return;

    if (!muteUserId) {
      setChatActionError('Выберите жильца.');
      return;
    }

    setChatActionError(null);
    setChatActionSaved(null);

    try {
      await unmuteResident(chat.chat_id, Number(muteUserId));
      setChatActionSaved('Ограничение снято.');
    } catch (err) {
      setChatActionError(errorText(err));
    }
  };

  const handleMeterSubmit = (event: FormEvent) => {
    event.preventDefault();
    setMeterFilter({ ...meterDraft });
  };

  const handleCsv = async () => {
    setCsvLoading(true);
    setMeterError(null);

    try {
      const blob = await downloadMetersCsv({
        frm: `${meterFilter.from}T00:00:00`,
        to: `${meterFilter.to}T23:59:59`,
        bucket: meterFilter.bucket,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'meters.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMeterError(errorText(err));
    } finally {
      setCsvLoading(false);
    }
  };

  const targetOptions =
    announcementForm.scope === 'building'
      ? buildings.map((building) => ({
          value: String(building.id),
          label: building.name,
        }))
      : buildings.flatMap((building) =>
          building.entrances.map((entrance) => ({
            value: String(entrance.id),
            label: `${building.name}, подъезд ${entrance.number}`,
          })),
        );

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Коммуникация и отчёты</h1>
          <p>Объявления, модерация чата дома, показания счётчиков и аналитика.</p>
        </div>
        <button type="button" className={styles.primaryButton} onClick={handleRefresh}>
          <RefreshCw size={18} />
          Обновить
        </button>
      </div>

      {!isAdmin && (
        <div className={styles.info}>
          <Lock size={18} />
          <span>
            Создание объявлений, модерация чата и показания счётчиков доступны только
            администратору — так устроены права в API. Вам доступны аналитика и список
            объявлений.
          </span>
        </div>
      )}

      <div className={styles.grid}>
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <BarChart3 size={18} />
              </span>
              <h2>Аналитика</h2>
            </div>
            <label className={styles.compactField}>
              <span>Период</span>
              <select
                className={styles.select}
                value={analyticsDays}
                onChange={(event) => setAnalyticsDays(Number(event.target.value))}
              >
                <option value={7}>7 дней</option>
                <option value={30}>30 дней</option>
                <option value={90}>90 дней</option>
              </select>
            </label>
          </div>

          {analyticsError && <div className={styles.error}>{analyticsError}</div>}

          {analyticsLoading ? (
            <p className={styles.muted}>Загрузка аналитики...</p>
          ) : analytics ? (
            <>
              <div className={styles.statsGrid}>
                <div className={styles.statCard}>
                  <span>Заявки</span>
                  <strong>{analytics.requests.total}</strong>
                </div>
                <div className={styles.statCard}>
                  <span>Аварии</span>
                  <strong>{analytics.alarms}</strong>
                </div>
                <div className={styles.statCard}>
                  <span>Среднее решение</span>
                  <strong>
                    {analytics.requests.avg_resolution_hours === null
                      ? '—'
                      : `${formatNumber(analytics.requests.avg_resolution_hours)} ч`}
                  </strong>
                </div>
                <div className={styles.statCard}>
                  <span>Расход воды</span>
                  <strong>{formatNumber(analytics.water_m3)} м³</strong>
                </div>
              </div>

              <div className={styles.statusBlock}>
                <h3>Заявки по статусам</h3>
                {Object.keys(analytics.requests.by_status).length === 0 ? (
                  <p className={styles.muted}>Заявок за период нет.</p>
                ) : (
                  <div className={styles.statusList}>
                    {Object.entries(analytics.requests.by_status).map(([status, count]) => (
                      <div key={status} className={styles.statusRow}>
                        <span>{requestStatusLabel(status)}</span>
                        <strong>{count}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className={styles.muted}>Данных нет.</p>
          )}
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <Megaphone size={18} />
              </span>
              <h2>Объявления</h2>
            </div>
          </div>

          {isAdmin ? (
            <form className={styles.form} onSubmit={handleAnnouncementSubmit}>
              <label className={styles.field}>
                <span>Заголовок</span>
                <input
                  className={styles.input}
                  value={announcementForm.title}
                  onChange={(event) =>
                    setAnnouncementForm({ ...announcementForm, title: event.target.value })
                  }
                  placeholder="Например, отключение воды"
                />
              </label>

              <label className={styles.field}>
                <span>Текст</span>
                <textarea
                  className={styles.textarea}
                  rows={3}
                  value={announcementForm.text}
                  onChange={(event) =>
                    setAnnouncementForm({ ...announcementForm, text: event.target.value })
                  }
                  placeholder="Что нужно сообщить жильцам"
                />
              </label>

              <div className={styles.formRow}>
                <label className={styles.field}>
                  <span>Кому</span>
                  <select
                    className={styles.select}
                    value={announcementForm.scope}
                    onChange={(event) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        scope: event.target.value,
                        target_id: '',
                      })
                    }
                  >
                    <option value="all">Всем</option>
                    <option value="building">Дому</option>
                    <option value="entrance">Подъезду</option>
                  </select>
                </label>

                {announcementForm.scope !== 'all' && (
                  <label className={styles.field}>
                    <span>{announcementForm.scope === 'building' ? 'Дом' : 'Подъезд'}</span>
                    <select
                      className={styles.select}
                      value={announcementForm.target_id}
                      onChange={(event) =>
                        setAnnouncementForm({
                          ...announcementForm,
                          target_id: event.target.value,
                        })
                      }
                    >
                      <option value="">Выберите</option>
                      {targetOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className={styles.field}>
                  <span>Важность</span>
                  <select
                    className={styles.select}
                    value={announcementForm.priority}
                    onChange={(event) =>
                      setAnnouncementForm({
                        ...announcementForm,
                        priority: event.target.value,
                      })
                    }
                  >
                    <option value="normal">Обычное</option>
                    <option value="high">Важное</option>
                  </select>
                </label>
              </div>

              {announcementFormError && (
                <div className={styles.error}>{announcementFormError}</div>
              )}
              {announcementSaved && <div className={styles.success}>{announcementSaved}</div>}

              <button
                type="submit"
                className={styles.primaryButton}
                disabled={announcementSaving}
              >
                <Megaphone size={16} />
                {announcementSaving ? 'Публикация...' : 'Опубликовать'}
              </button>
            </form>
          ) : (
            <p className={styles.hint}>
              Создавать объявления может только администратор. Ниже — опубликованные
              объявления и число прочитавших.
            </p>
          )}

          {dictionaryError && <div className={styles.error}>{dictionaryError}</div>}
          {announcementsError && <div className={styles.error}>{announcementsError}</div>}

          <div className={styles.announcementList}>
            <h3>Опубликовано</h3>
            {announcementsLoading ? (
              <p className={styles.muted}>Загрузка объявлений...</p>
            ) : announcements.length === 0 ? (
              <p className={styles.muted}>Объявлений пока нет.</p>
            ) : (
              announcements.map((item) => (
                <article key={item.id} className={styles.announcement}>
                  <div className={styles.announcementTop}>
                    <strong>{item.title}</strong>
                    <span
                      className={
                        item.priority === 'high' ? styles.badgeHigh : styles.badgeNormal
                      }
                    >
                      {item.priority === 'high' ? 'Важное' : 'Обычное'}
                    </span>
                  </div>
                  <p className={styles.announcementText}>{item.text}</p>
                  <div className={styles.metaRow}>
                    <span>{scopeLabel(item, buildings)}</span>
                    <span>{formatDate(item.created_at)}</span>
                    <span>Прочитали: {readCounts[item.id] ?? 0}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </div>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitle}>
            <span className={styles.cardIcon}>
              <MessageSquare size={18} />
            </span>
            <h2>Общий чат дома</h2>
          </div>
        </div>

        {!isAdmin ? (
          <div className={styles.locked}>
            <Lock size={20} />
            <span>
              Модерация общего чата доступна только администратору: API закрывает общий чат
              дома для ролей support и staff.
            </span>
          </div>
        ) : (
          <>
            <div className={styles.chatToolbar}>
              <label className={styles.compactField}>
                <span>Дом</span>
                <select
                  className={styles.select}
                  value={selectedBuildingId}
                  onChange={(event) => setSelectedBuildingId(event.target.value)}
                >
                  {buildings.length === 0 && <option value="">Нет домов</option>}
                  {buildings.map((building) => (
                    <option key={building.id} value={building.id}>
                      {building.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {chatError && <div className={styles.error}>{chatError}</div>}
            {chatActionError && <div className={styles.error}>{chatActionError}</div>}
            {chatActionSaved && <div className={styles.success}>{chatActionSaved}</div>}

            {chatLoading ? (
              <p className={styles.muted}>Загрузка чата...</p>
            ) : chat ? (
              <>
                <div className={styles.messages}>
                  {messages.length === 0 ? (
                    <p className={styles.muted}>В чате пока нет сообщений.</p>
                  ) : (
                    messages.map((message) => (
                      <div
                        key={message.id}
                        className={message.deleted ? styles.messageDeleted : styles.message}
                      >
                        <div className={styles.messageTop}>
                          <strong>{authorName(message, chat)}</strong>
                          <span className={styles.messageDate}>
                            {formatDate(message.created_at)}
                          </span>
                          {message.pinned && !message.deleted && (
                            <span className={styles.badgePin}>
                              <Pin size={12} />
                              Закреплено
                            </span>
                          )}
                        </div>

                        <p>{message.deleted ? 'Сообщение удалено' : message.text}</p>

                        {!message.deleted && (
                          <div className={styles.messageActions}>
                            {!message.pinned && (
                              <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => void handlePin(message.id)}
                              >
                                <Pin size={14} />
                                Закрепить
                              </button>
                            )}
                            <button
                              type="button"
                              className={styles.dangerButton}
                              onClick={() => void handleDelete(message.id)}
                            >
                              <Trash2 size={14} />
                              Удалить
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form className={styles.muteForm} onSubmit={handleMute}>
                  <h3>Временное ограничение жильца</h3>
                  <div className={styles.muteRow}>
                    <label className={styles.field}>
                      <span>Жилец</span>
                      <select
                        className={styles.select}
                        value={muteUserId}
                        onChange={(event) => setMuteUserId(event.target.value)}
                      >
                        <option value="">Выберите жильца</option>
                        {residents.map((resident) => (
                          <option key={resident.id} value={resident.id}>
                            {resident.name || resident.login} ({resident.login})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={styles.field}>
                      <span>Ограничить до</span>
                      <input
                        type="datetime-local"
                        className={styles.input}
                        value={muteUntil}
                        onChange={(event) => setMuteUntil(event.target.value)}
                      />
                    </label>
                  </div>

                  <div className={styles.muteActions}>
                    <button
                      type="submit"
                      className={styles.primaryButton}
                      disabled={residents.length === 0}
                    >
                      <UserX size={16} />
                      Ограничить
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handleUnmute()}
                    >
                      Снять ограничение
                    </button>
                  </div>

                  <p className={styles.hint}>
                    Ограничение действует до указанного времени. Список активных ограничений
                    API не отдаёт, поэтому снять его можно, выбрав жильца и нажав кнопку.
                  </p>
                </form>
              </>
            ) : (
              <p className={styles.muted}>Выберите дом, чтобы открыть чат.</p>
            )}
          </>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitle}>
            <span className={styles.cardIcon}>
              <Gauge size={18} />
            </span>
            <h2>Показания счётчиков</h2>
          </div>
        </div>

        {!isAdmin ? (
          <div className={styles.locked}>
            <Lock size={20} />
            <span>
              Показания по всем квартирам и выгрузка CSV доступны только администратору — так
              устроены права в API.
            </span>
          </div>
        ) : (
          <>
            <form className={styles.filterForm} onSubmit={handleMeterSubmit}>
              <label className={styles.field}>
                <span>С</span>
                <input
                  type="date"
                  className={styles.input}
                  value={meterDraft.from}
                  onChange={(event) =>
                    setMeterDraft({ ...meterDraft, from: event.target.value })
                  }
                />
              </label>

              <label className={styles.field}>
                <span>По</span>
                <input
                  type="date"
                  className={styles.input}
                  value={meterDraft.to}
                  onChange={(event) =>
                    setMeterDraft({ ...meterDraft, to: event.target.value })
                  }
                />
              </label>

              <label className={styles.field}>
                <span>Группировка</span>
                <select
                  className={styles.select}
                  value={meterDraft.bucket}
                  onChange={(event) =>
                    setMeterDraft({ ...meterDraft, bucket: event.target.value })
                  }
                >
                  <option value="day">По дням</option>
                  <option value="month">По месяцам</option>
                </select>
              </label>

              <div className={styles.filterActions}>
                <button type="submit" className={styles.primaryButton}>
                  Показать
                </button>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void handleCsv()}
                  disabled={csvLoading}
                >
                  <Download size={16} />
                  {csvLoading ? 'Выгрузка...' : 'CSV'}
                </button>
              </div>
            </form>

            {meterError && <div className={styles.error}>{meterError}</div>}

            {meterLoading ? (
              <p className={styles.muted}>Загрузка показаний...</p>
            ) : meterRows.length === 0 ? (
              <p className={styles.muted}>За выбранный период показаний нет.</p>
            ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Квартира</th>
                      <th>Ресурс</th>
                      <th>Первое показание</th>
                      <th>Последнее показание</th>
                      <th>Расход</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meterRows.map((row) => (
                      <tr key={`${row.apartmentId}-${row.kind}`}>
                        <td>{row.apartment}</td>
                        <td>{resourceTitle(row.kind)}</td>
                        <td>
                          {row.first
                            ? `${formatNumber(row.first.total)} (${formatDate(row.first.ts)})`
                            : '—'}
                        </td>
                        <td>
                          {row.last
                            ? `${formatNumber(row.last.total)} (${formatDate(row.last.ts)})`
                            : '—'}
                        </td>
                        <td>
                          {row.usage === null
                            ? '—'
                            : `${formatNumber(row.usage)} ${resourceUnit(row.kind)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default ReportsPage;
