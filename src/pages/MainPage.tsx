import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  CloudSun,
  Droplets,
  Headphones,
  MessageSquare,
  Monitor,
  Receipt,
  RefreshCw,
  Settings,
  Users,
  Wallet,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  getActiveAlarms,
  getDebtors,
  getDevices,
  getRequests,
  getSummary,
  getWeather,
} from '../api/monitoring';
import type {
  Alarm,
  Debtors,
  Device,
  ServiceRequest,
  Summary,
  Weather,
} from '../api/monitoring';
import styles from './MainPage.module.css';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

type QuickLink = {
  to: string;
  label: string;
  hint: string;
  icon: typeof Monitor;
};

const OPEN_REQUEST_STATUSES = ['new', 'assigned', 'in_progress'];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Администратор УК',
  support: 'Специалист поддержки',
  staff: 'Сотрудник',
};

const REQUEST_STATUS_LABELS: Record<string, string> = {
  new: 'Новая',
  assigned: 'Назначена',
  in_progress: 'В работе',
  done: 'Выполнена',
  closed: 'Закрыта',
  cancelled: 'Отменена',
};

const LEVEL_LABELS: Record<string, string> = {
  critical: 'Критический',
  warning: 'Предупреждение',
  info: 'Информация',
};

const ALARM_TYPE_LABELS: Record<string, string> = {
  leak: 'Протечка',
  gas: 'Газ',
  smoke: 'Дым',
  water: 'Вода',
  tank: 'Бак',
};

const ZONE_LABELS: Record<string, string> = {
  water: 'Водопровод',
  yard: 'Двор',
  parking: 'Парковка',
  gate: 'Шлагбаум',
  entrance: 'Подъезд',
  flat: 'Квартиры',
};

const QUICK_LINKS: QuickLink[] = [
  { to: '/monitoring', label: 'Мониторинг', hint: 'Оборудование и датчики', icon: Monitor },
  { to: '/incidents', label: 'Работа с проблемами', hint: 'Заявки и инциденты', icon: Wrench },
  { to: '/support', label: 'Поддержка жильцов', hint: 'Очередь обращений', icon: Headphones },
  { to: '/users', label: 'Жильцы и доступ', hint: 'Квартиры и пропуска', icon: Users },
  { to: '/billing', label: 'Начисления', hint: 'Квитанции и платежи', icon: Receipt },
  { to: '/reports', label: 'Коммуникация и отчёты', hint: 'Объявления и статистика', icon: MessageSquare },
  { to: '/settings', label: 'Настройки', hint: 'Профиль и параметры', icon: Settings },
];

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
  return err instanceof Error ? err.message : 'Не удалось загрузить данные.';
}

function formatDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(value);
}

function numberOrNull(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function requestStatusLabel(status: string) {
  return REQUEST_STATUS_LABELS[status] ?? status;
}

function requestStatusClass(status: string) {
  if (status === 'done' || status === 'closed') return styles.badgeOk;
  if (status === 'cancelled') return styles.badgeOff;
  return styles.badgeInfo;
}

function levelLabel(level: string) {
  return LEVEL_LABELS[level] ?? level;
}

function levelClass(level: string) {
  if (level === 'critical') return styles.badgeCritical;
  if (level === 'warning') return styles.badgeWarning;
  return styles.badgeInfo;
}

function alarmTypeLabel(type: string) {
  return ALARM_TYPE_LABELS[type] ?? type;
}

function zoneLabel(zone: string) {
  return ZONE_LABELS[zone] ?? zone;
}

function MainPage() {
  const user = useMemo(() => readCurrentUser(), []);
  const canSeeAlarms = Boolean(user) && user?.role !== 'staff';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<Summary | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [debtors, setDebtors] = useState<Debtors['items']>([]);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    const tasks: Array<Promise<unknown>> = [
      getSummary().then(setSummary),
      getDevices().then((data) => setDevices(data.items)),
      getDebtors().then((data) => setDebtors(data.items)),
      getWeather().then(setWeather),
      getRequests({ limit: 6 }).then((data) => setRequests(data.items)),
    ];

    if (canSeeAlarms) {
      tasks.push(getActiveAlarms().then((data) => setAlarms(data.items)));
    } else {
      setAlarms([]);
    }

    const results = await Promise.allSettled(tasks);
    const messages = new Set<string>();
    results.forEach((result) => {
      if (result.status === 'rejected') {
        messages.add(errorText(result.reason));
      }
    });

    if (messages.size > 0) {
      setError(Array.from(messages).join(' '));
    }
    setLoading(false);
  }, [canSeeAlarms]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const openRequests = useMemo(() => {
    if (!summary) return 0;
    return OPEN_REQUEST_STATUSES.reduce(
      (sum, status) => sum + (summary.requests.by_status[status] ?? 0),
      0,
    );
  }, [summary]);

  const debtTotal = useMemo(
    () => debtors.reduce((sum, debtor) => sum + debtor.debt, 0),
    [debtors],
  );

  const onlineDevices = useMemo(
    () => devices.filter((device) => device.online).length,
    [devices],
  );

  const weatherState = weather?.state;
  const temperature = numberOrNull(weatherState?.temp);
  const humidity = numberOrNull(weatherState?.humidity);
  const pressure = numberOrNull(weatherState?.pressure);
  const wind = numberOrNull(weatherState?.wind);
  const hasWeather = [temperature, humidity, pressure, wind].some((value) => value !== null);

  const displayName = user?.name || user?.login || 'пользователь';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Главная</h1>
          <p>
            Здравствуйте, {displayName}
            {user ? ` · ${ROLE_LABELS[user.role] ?? user.role}` : ''}. Сводка по дому за
            последние {summary?.period_days ?? 30} дней.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => void loadAll()}
          disabled={loading}
        >
          <RefreshCw size={16} />
          {loading ? 'Обновляем...' : 'Обновить'}
        </button>
      </header>

      {error && <div className={styles.error}>{error}</div>}

      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <div className={styles.statTop}>
            <span className={styles.statIcon}>
              <ClipboardList size={18} />
            </span>
            <span>Заявки за 30 дней</span>
          </div>
          <strong>{summary ? summary.requests.total : '—'}</strong>
          <span className={styles.statHint}>
            {summary
              ? `${openRequests} в работе${
                  summary.requests.avg_resolution_hours !== null
                    ? ` · среднее ${summary.requests.avg_resolution_hours} ч`
                    : ''
                }`
              : 'нет данных'}
          </span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statTop}>
            <span className={styles.statIcon}>
              <AlertTriangle size={18} />
            </span>
            <span>Тревоги за 30 дней</span>
          </div>
          <strong>{summary ? summary.alarms : '—'}</strong>
          <span className={styles.statHint}>
            {canSeeAlarms ? `${alarms.length} активных` : 'доступно admin и support'}
          </span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statTop}>
            <span className={styles.statIcon}>
              <Droplets size={18} />
            </span>
            <span>Расход воды</span>
          </div>
          <strong>{summary ? `${summary.water_m3} м³` : '—'}</strong>
          <span className={styles.statHint}>за 30 дней по всем квартирам</span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statTop}>
            <span className={styles.statIcon}>
              <Wallet size={18} />
            </span>
            <span>Задолженность</span>
          </div>
          <strong>{formatMoney(debtTotal)}</strong>
          <span className={styles.statHint}>{debtors.length} квартир с долгом</span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statTop}>
            <span className={styles.statIcon}>
              <Wifi size={18} />
            </span>
            <span>Устройства онлайн</span>
          </div>
          <strong>
            {devices.length > 0 ? `${onlineDevices} / ${devices.length}` : '—'}
          </strong>
          <span className={styles.statHint}>
            {devices.length > 0
              ? `офлайн: ${devices.length - onlineDevices}`
              : 'нет данных'}
          </span>
        </div>
      </div>

      <div className={styles.columns}>
        <div className={styles.column}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <AlertTriangle size={18} />
                </span>
                <h2>Последние тревоги</h2>
                {canSeeAlarms && <span className={styles.countBadge}>{alarms.length}</span>}
              </div>
              <Link to="/monitoring" className={styles.link}>
                Мониторинг
                <ArrowRight size={14} />
              </Link>
            </div>

            {!canSeeAlarms ? (
              <p className={styles.muted}>
                Тревоги доступны ролям admin и support — для staff API возвращает 403.
              </p>
            ) : alarms.length === 0 ? (
              <p className={styles.muted}>Активных тревог нет.</p>
            ) : (
              <ul className={styles.list}>
                {alarms.slice(0, 5).map((alarm) => (
                  <li key={alarm.id} className={styles.listItem}>
                    <div className={styles.itemMain}>
                      <span className={levelClass(alarm.level)}>{levelLabel(alarm.level)}</span>
                      <strong>{alarmTypeLabel(alarm.type)}</strong>
                      <span className={styles.muted}>{zoneLabel(alarm.zone)}</span>
                    </div>
                    <span className={styles.itemDate}>{formatDate(alarm.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <Wrench size={18} />
                </span>
                <h2>Последние заявки</h2>
                <span className={styles.countBadge}>{requests.length}</span>
              </div>
              <Link to="/incidents" className={styles.link}>
                Все заявки
                <ArrowRight size={14} />
              </Link>
            </div>

            {requests.length === 0 ? (
              <p className={styles.muted}>Заявок нет.</p>
            ) : (
              <ul className={styles.list}>
                {requests.slice(0, 6).map((request) => (
                  <li key={request.id} className={styles.listItem}>
                    <div className={styles.itemMain}>
                      <span className={requestStatusClass(request.status)}>
                        {requestStatusLabel(request.status)}
                      </span>
                      <span className={styles.itemText}>
                        {request.description || `Заявка #${request.id}`}
                      </span>
                    </div>
                    <span className={styles.itemDate}>{formatDate(request.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className={styles.column}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <CloudSun size={18} />
                </span>
                <h2>Погода во дворе</h2>
              </div>
              {weather?.ts && <span className={styles.itemDate}>{formatDate(weather.ts)}</span>}
            </div>

            {!hasWeather ? (
              <p className={styles.muted}>Нет данных о погоде.</p>
            ) : (
              <div className={styles.weatherGrid}>
                <div className={styles.weatherRow}>
                  <span>Температура</span>
                  <strong>
                    {temperature !== null
                      ? `${temperature > 0 ? '+' : ''}${temperature.toFixed(1)} °C`
                      : '—'}
                  </strong>
                </div>
                <div className={styles.weatherRow}>
                  <span>Влажность</span>
                  <strong>{humidity !== null ? `${Math.round(humidity)}%` : '—'}</strong>
                </div>
                <div className={styles.weatherRow}>
                  <span>Давление</span>
                  <strong>
                    {pressure !== null ? `${Math.round(pressure)} мм рт. ст.` : '—'}
                  </strong>
                </div>
                <div className={styles.weatherRow}>
                  <span>Ветер</span>
                  <strong>{wind !== null ? `${wind.toFixed(1)} м/с` : '—'}</strong>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default MainPage;
