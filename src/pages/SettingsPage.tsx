import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Clock,
  Gauge,
  History,
  Lightbulb,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  getAudit,
  getBins,
  getLighting,
  getSupportSettings,
  getThresholds,
  getUsers,
  markBinEmptied,
  putLighting,
  putSupportSettings,
  putThreshold,
} from '../api/settings';
import type {
  AuditItem,
  Bin,
  SettingsUser,
  SupportSettings,
  Threshold,
} from '../api/settings';
import styles from './SettingsPage.module.css';

type ThresholdForm = {
  warning: string;
  critical: string;
  direction: string;
};

type LightingForm = {
  mode: string;
  on: string;
  off: string;
  night_saving: boolean;
};

type AuditFilter = {
  user_id: string;
  action: string;
  from: string;
  to: string;
};

type StoredUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

const EMPTY_AUDIT_FILTER: AuditFilter = {
  user_id: '',
  action: '',
  from: '',
  to: '',
};

const GARBAGE_THRESHOLD_KEY = 'settings.garbage_threshold';

function readGarbageThreshold() {
  return localStorage.getItem(GARBAGE_THRESHOLD_KEY) ?? '90';
}

const METRIC_INFO: Record<string, { title: string; unit: string }> = {
  'water.pressure.bar': { title: 'Давление воды', unit: 'бар' },
  'water.tank.level': { title: 'Уровень воды в баке', unit: '%' },
  'flat.air.co2': { title: 'CO₂ в квартире', unit: 'ppm' },
  'flat.smoke.level': { title: 'Дым в квартире', unit: '' },
  'entrance.smoke.level': { title: 'Дым в подъезде', unit: '' },
};

const ACTION_LABELS: Record<string, string> = {
  'access.entrance.open': 'Открыт подъезд',
  'access.gate.open': 'Открыты ворота',
  'key.create': 'Создан ключ',
  'yard.lighting': 'Настройка фонарей',
  'yard.bin.emptied': 'Отмечен вывоз мусора',
  'yard.irrigation': 'Настройка полива',
  'threshold.put': 'Изменён порог тревоги',
  'water.pump': 'Управление насосом',
  'water.valve': 'Управление задвижкой',
  'billing.tariffs': 'Изменены тарифы',
  'billing.pay': 'Оплата счёта',
  'board.command': 'Команда контроллеру',
  'security.arm': 'Охрана включена',
  'security.disarm': 'Охрана выключена',
  'scenario.run': 'Запущен сценарий',
  'user.create': 'Создан пользователь',
  'user.patch': 'Изменён пользователь',
  'demo.reset': 'Сброс демо-данных',
  'demo.burst': 'Имитация прорыва',
};

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Не удалось выполнить действие.';
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU');
}

function metricTitle(metric: string) {
  return METRIC_INFO[metric]?.title ?? metric;
}

function metricUnit(metric: string) {
  return METRIC_INFO[metric]?.unit ?? '';
}

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function formatDetails(details: unknown) {
  if (details === null || details === undefined) return '—';
  if (typeof details !== 'object') return String(details);

  const entries = Object.entries(details as Record<string, unknown>);
  if (entries.length === 0) return '—';

  return entries
    .map(([key, value]) => {
      const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
      return `${key}: ${text}`;
    })
    .join(', ');
}

function readCurrentUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredUser>;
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

function buildThresholdForms(items: Threshold[]) {
  const forms: Record<string, ThresholdForm> = {};

  items.forEach((item) => {
    forms[item.metric] = {
      warning: String(item.warning ?? ''),
      critical: String(item.critical ?? ''),
      direction: item.direction ?? 'above',
    };
  });

  return forms;
}

function SettingsPage() {
  const currentUser = useMemo(() => readCurrentUser(), []);
  const canEmptyBins = currentUser?.role === 'admin' || currentUser?.role === 'staff';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [thresholds, setThresholds] = useState<Threshold[]>([]);
  const [thresholdForms, setThresholdForms] = useState<Record<string, ThresholdForm>>({});
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [thresholdSaved, setThresholdSaved] = useState<string | null>(null);
  const [savingThreshold, setSavingThreshold] = useState<string | null>(null);

  const [lightingForm, setLightingForm] = useState<LightingForm>({
    mode: 'auto',
    on: '18:00',
    off: '07:00',
    night_saving: false,
  });
  const [lightingError, setLightingError] = useState<string | null>(null);
  const [lightingSaved, setLightingSaved] = useState<string | null>(null);
  const [lightingSaving, setLightingSaving] = useState(false);

  const [garbageThreshold, setGarbageThreshold] = useState(readGarbageThreshold);
  const [garbageError, setGarbageError] = useState<string | null>(null);
  const [garbageSaved, setGarbageSaved] = useState<string | null>(null);
  const [bins, setBins] = useState<Bin[]>([]);
  const [binsError, setBinsError] = useState<string | null>(null);
  const [binsSaved, setBinsSaved] = useState<string | null>(null);
  const [emptyingBin, setEmptyingBin] = useState<string | null>(null);

  const [supportForm, setSupportForm] = useState<SupportSettings>({
    work_from: '09:00',
    work_to: '18:00',
    tz: 'Europe/Moscow',
    auto_reply: 'Мы ответим в рабочее время.',
    auto_assign: true,
  });
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSaved, setSupportSaved] = useState<string | null>(null);
  const [supportSaving, setSupportSaving] = useState(false);

  const [users, setUsers] = useState<SettingsUser[]>([]);
  const [auditDraft, setAuditDraft] = useState<AuditFilter>({ ...EMPTY_AUDIT_FILTER });
  const [auditFilter, setAuditFilter] = useState<AuditFilter>({ ...EMPTY_AUDIT_FILTER });
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]);
  const [auditCursor, setAuditCursor] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);

  const userNames = useMemo(() => {
    const map = new Map<number, string>();

    users.forEach((user) => {
      map.set(user.id, user.name || user.login);
    });

    if (currentUser) {
      map.set(currentUser.id, currentUser.name || currentUser.login);
    }

    return map;
  }, [users, currentUser]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setBinsError(null);

    const usersPromise =
      currentUser?.role === 'staff'
        ? Promise.resolve({ items: [] as SettingsUser[], next_cursor: null })
        : getUsers();

    const [thresholdsResult, lightingResult, supportResult, binsResult, usersResult] =
      await Promise.allSettled([
        getThresholds(),
        getLighting(),
        getSupportSettings(),
        getBins(),
        usersPromise,
      ]);

    const errors: string[] = [];

    if (thresholdsResult.status === 'fulfilled') {
      setThresholds(thresholdsResult.value.items);
      setThresholdForms(buildThresholdForms(thresholdsResult.value.items));
    } else {
      errors.push(`Пороги: ${errorText(thresholdsResult.reason)}`);
    }

    if (lightingResult.status === 'fulfilled') {
      const lighting = lightingResult.value;
      setLightingForm({
        mode: lighting.mode ?? 'auto',
        on: lighting.schedule?.on ?? '18:00',
        off: lighting.schedule?.off ?? '07:00',
        night_saving: Boolean(lighting.night_saving),
      });
    } else {
      errors.push(`Фонари: ${errorText(lightingResult.reason)}`);
    }

    if (supportResult.status === 'fulfilled') {
      setSupportForm(supportResult.value);
    } else {
      errors.push(`Поддержка: ${errorText(supportResult.reason)}`);
    }

    if (binsResult.status === 'fulfilled') {
      setBins(binsResult.value.items);
    } else {
      setBinsError(errorText(binsResult.reason));
    }

    if (usersResult.status === 'fulfilled') {
      setUsers(usersResult.value.items);
    } else {
      setUsers([]);
    }

    setLoadError(errors.length > 0 ? errors.join(' ') : null);
    setLoading(false);
  }, [currentUser]);

  const loadAudit = useCallback(
    async (append = false, cursor?: string | null) => {
      setAuditLoading(true);
      setAuditError(null);

      try {
        const data = await getAudit({
          user_id: auditFilter.user_id ? Number(auditFilter.user_id) : undefined,
          action: auditFilter.action.trim() || undefined,
          frm: auditFilter.from ? `${auditFilter.from}T00:00:00` : undefined,
          to: auditFilter.to ? `${auditFilter.to}T23:59:59` : undefined,
          limit: 50,
          cursor: append ? cursor ?? undefined : undefined,
        });

        setAuditItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setAuditCursor(data.next_cursor);
      } catch (err) {
        setAuditError(errorText(err));
      } finally {
        setAuditLoading(false);
      }
    },
    [auditFilter],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSettings();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadSettings]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAudit(false);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAudit]);

  const handleRefresh = () => {
    void loadSettings();
    void loadAudit(false);
  };

  const handleThresholdChange = (
    metric: string,
    field: keyof ThresholdForm,
    value: string,
  ) => {
    setThresholdForms((prev) => {
      const current = prev[metric] ?? {
        warning: '',
        critical: '',
        direction: 'above',
      };

      return {
        ...prev,
        [metric]: { ...current, [field]: value },
      };
    });
    setThresholdSaved(null);
  };

  const handleThresholdSave = async (metric: string) => {
    const form = thresholdForms[metric];
    if (!form) return;

    if (form.warning.trim() === '' || form.critical.trim() === '') {
      setThresholdError('Заполните оба порога.');
      return;
    }

    const warning = Number(form.warning);
    const critical = Number(form.critical);

    if (!Number.isFinite(warning) || !Number.isFinite(critical)) {
      setThresholdError('Пороги должны быть числами.');
      return;
    }

    setSavingThreshold(metric);
    setThresholdError(null);
    setThresholdSaved(null);

    try {
      const updated = await putThreshold(metric, {
        warning,
        critical,
        direction: form.direction,
      });

      setThresholds((prev) =>
        prev.map((item) => (item.metric === metric ? updated : item)),
      );
      setThresholdForms((prev) => ({
        ...prev,
        [metric]: {
          warning: String(updated.warning),
          critical: String(updated.critical),
          direction: updated.direction,
        },
      }));
      setThresholdSaved(`Порог «${metricTitle(metric)}» сохранён.`);
      void loadAudit(false);
    } catch (err) {
      setThresholdError(errorText(err));
    } finally {
      setSavingThreshold(null);
    }
  };

  const handleLightingSave = async (event: FormEvent) => {
    event.preventDefault();
    setLightingSaving(true);
    setLightingError(null);
    setLightingSaved(null);

    try {
      const updated = await putLighting({
        mode: lightingForm.mode,
        schedule: { on: lightingForm.on, off: lightingForm.off },
        night_saving: lightingForm.night_saving,
      });

      setLightingForm({
        mode: updated.mode ?? lightingForm.mode,
        on: updated.schedule?.on ?? lightingForm.on,
        off: updated.schedule?.off ?? lightingForm.off,
        night_saving: Boolean(updated.night_saving),
      });
      setLightingSaved('Расписание фонарей сохранено.');
      void loadAudit(false);
    } catch (err) {
      setLightingError(errorText(err));
    } finally {
      setLightingSaving(false);
    }
  };

  const handleGarbageThresholdSave = () => {
    const value = Number(garbageThreshold);

    if (!Number.isInteger(value) || value < 1 || value > 100) {
      setGarbageError('Введите целое число от 1 до 100.');
      return;
    }

    // Здесь должен быть запрос к API. Пока эндпоинта нет, сохраняем значение локально.
    // Когда эндпоинт появится, здесь будет запрос, например:
    // await putGarbageThreshold({ percent: value });
    localStorage.setItem(GARBAGE_THRESHOLD_KEY, String(value));
    setGarbageError(null);
    setGarbageSaved(`Порог ${value}% сохранён.`);
  };

  const handleBinEmptied = async (id: string) => {
    setEmptyingBin(id);
    setBinsError(null);
    setBinsSaved(null);

    try {
      await markBinEmptied(id);
      const data = await getBins();
      setBins(data.items);
      setBinsSaved('Вывоз отмечен.');
      void loadAudit(false);
    } catch (err) {
      setBinsError(errorText(err));
    } finally {
      setEmptyingBin(null);
    }
  };

  const handleSupportSave = async (event: FormEvent) => {
    event.preventDefault();

    if (!supportForm.work_from || !supportForm.work_to) {
      setSupportError('Укажите начало и конец рабочего времени.');
      return;
    }

    if (!supportForm.tz.trim()) {
      setSupportError('Укажите часовой пояс.');
      return;
    }

    if (supportForm.work_from >= supportForm.work_to) {
      setSupportError('Начало работы должно быть раньше конца.');
      return;
    }

    setSupportSaving(true);
    setSupportError(null);
    setSupportSaved(null);

    try {
      const updated = await putSupportSettings(supportForm);
      setSupportForm(updated);
      setSupportSaved('Настройки поддержки сохранены.');
      void loadAudit(false);
    } catch (err) {
      setSupportError(errorText(err));
    } finally {
      setSupportSaving(false);
    }
  };

  const handleAuditSubmit = (event: FormEvent) => {
    event.preventDefault();
    setAuditFilter({ ...auditDraft });
  };

  const handleAuditReset = () => {
    setAuditDraft({ ...EMPTY_AUDIT_FILTER });
    setAuditFilter({ ...EMPTY_AUDIT_FILTER });
  };

  if (loading) {
    return (
      <div className={styles.page}>
        <h1>Настройки</h1>
        <p className={styles.muted}>Загрузка настроек...</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Настройки</h1>
          <p>Пороги тревог, фонари, вывоз мусора, поддержка и журнал действий.</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.refreshButton} onClick={handleRefresh}>
            <RefreshCw size={18} />
            Обновить
          </button>
        </div>
      </div>

      {loadError && <div className={styles.error}>{loadError}</div>}

      <div className={styles.grid}>
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <Gauge size={18} />
              </span>
              <h2>Пороги тревог</h2>
            </div>
          </div>
          <p className={styles.hint}>Пороги для датчиков воды, дыма и воздуха.</p>

          {thresholdError && <div className={styles.error}>{thresholdError}</div>}
          {thresholdSaved && <div className={styles.success}>{thresholdSaved}</div>}

          {thresholds.length === 0 ? (
            <p className={styles.muted}>Пороги не найдены.</p>
          ) : (
            <div className={styles.thresholdList}>
              {thresholds.map((item) => {
                const form = thresholdForms[item.metric] ?? {
                  warning: '',
                  critical: '',
                  direction: 'above',
                };
                const unit = metricUnit(item.metric);

                return (
                  <div key={item.metric} className={styles.thresholdRow}>
                    <div className={styles.thresholdInfo}>
                      <strong>{metricTitle(item.metric)}</strong>
                      <span className={styles.muted}>
                        {item.metric}
                        {unit ? ` · ${unit}` : ''}
                      </span>
                    </div>

                    <div className={styles.thresholdFields}>
                      <label className={styles.compactField}>
                        <span>Предупреждение</span>
                        <input
                          type="number"
                          step="any"
                          className={styles.input}
                          value={form.warning}
                          onChange={(event) =>
                            handleThresholdChange(item.metric, 'warning', event.target.value)
                          }
                        />
                      </label>

                      <label className={styles.compactField}>
                        <span>Критический</span>
                        <input
                          type="number"
                          step="any"
                          className={styles.input}
                          value={form.critical}
                          onChange={(event) =>
                            handleThresholdChange(item.metric, 'critical', event.target.value)
                          }
                        />
                      </label>

                      <label className={styles.compactField}>
                        <span>Срабатывание</span>
                        <select
                          className={styles.select}
                          value={form.direction}
                          onChange={(event) =>
                            handleThresholdChange(item.metric, 'direction', event.target.value)
                          }
                        >
                          <option value="above">Выше порога</option>
                          <option value="below">Ниже порога</option>
                        </select>
                      </label>

                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={() => void handleThresholdSave(item.metric)}
                        disabled={savingThreshold === item.metric}
                      >
                        <Save size={16} />
                        {savingThreshold === item.metric ? 'Сохранение...' : 'Сохранить'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <Lightbulb size={18} />
              </span>
              <h2>Расписание фонарей</h2>
            </div>
          </div>
          <p className={styles.hint}>Режим работы и время включения уличных фонарей.</p>

          {lightingError && <div className={styles.error}>{lightingError}</div>}
          {lightingSaved && <div className={styles.success}>{lightingSaved}</div>}

          <form className={styles.form} onSubmit={handleLightingSave}>
            <label className={styles.field}>
              <span>Режим</span>
              <select
                className={styles.select}
                value={lightingForm.mode}
                onChange={(event) =>
                  setLightingForm({ ...lightingForm, mode: event.target.value })
                }
              >
                <option value="auto">Авто (по датчику)</option>
                <option value="schedule">По расписанию</option>
                <option value="manual">Вручную</option>
              </select>
            </label>

            <div className={styles.fieldRow}>
              <label className={styles.field}>
                <span>Включение</span>
                <input
                  type="time"
                  className={styles.input}
                  value={lightingForm.on}
                  onChange={(event) =>
                    setLightingForm({ ...lightingForm, on: event.target.value })
                  }
                />
              </label>

              <label className={styles.field}>
                <span>Выключение</span>
                <input
                  type="time"
                  className={styles.input}
                  value={lightingForm.off}
                  onChange={(event) =>
                    setLightingForm({ ...lightingForm, off: event.target.value })
                  }
                />
              </label>
            </div>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={lightingForm.night_saving}
                onChange={(event) =>
                  setLightingForm({ ...lightingForm, night_saving: event.target.checked })
                }
              />
              <span>Ночная экономия</span>
            </label>

            <button type="submit" className={styles.primaryButton} disabled={lightingSaving}>
              <Save size={16} />
              {lightingSaving ? 'Сохранение...' : 'Сохранить'}
            </button>
          </form>
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <Trash2 size={18} />
              </span>
              <h2>Контейнеры и вывоз</h2>
            </div>
          </div>
          <p className={styles.hint}>
            Заявка на вывоз создаётся автоматически, когда контейнер заполнен.
          </p>

          {garbageError && <div className={styles.error}>{garbageError}</div>}
          {garbageSaved && <div className={styles.success}>{garbageSaved}</div>}

          <div className={styles.field}>
            <span>Создавать заявку при заполненности, %</span>
            <div className={styles.inlineForm}>
              <input
                type="number"
                min={1}
                max={100}
                className={styles.input}
                value={garbageThreshold}
                onChange={(event) => {
                  setGarbageThreshold(event.target.value);
                  setGarbageSaved(null);
                }}
              />
              <button
                type="button"
                className={styles.primaryButton}
                onClick={handleGarbageThresholdSave}
              >
                <Save size={16} />
                Сохранить
              </button>
            </div>
            <p className={styles.hint}>
              Когда заполненность достигает этого значения, создаётся заявка на вывоз.
            </p>
          </div>

          <h3 className={styles.subTitle}>Текущая заполненность</h3>

          {binsError && <div className={styles.error}>{binsError}</div>}
          {binsSaved && <div className={styles.success}>{binsSaved}</div>}

          {bins.length === 0 ? (
            <p className={styles.muted}>Контейнеров нет.</p>
          ) : (
            <div className={styles.bins}>
              {bins.map((bin) => {
                const fill = Number(bin.state.fill ?? 0);
                const width = Math.min(100, Math.max(0, fill));

                return (
                  <div key={bin.id} className={styles.binRow}>
                    <div className={styles.binInfo}>
                      <strong>{bin.name}</strong>
                      <span className={styles.muted}>{bin.online ? 'Онлайн' : 'Офлайн'}</span>
                    </div>

                    <div className={styles.binFill}>
                      <div className={styles.progress}>
                        <span style={{ width: `${width}%` }} />
                      </div>
                      <span>{fill}%</span>
                    </div>

                    {canEmptyBins ? (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => void handleBinEmptied(bin.id)}
                        disabled={emptyingBin === bin.id}
                      >
                        <Trash2 size={16} />
                        {emptyingBin === bin.id ? '...' : 'Вывезти'}
                      </button>
                    ) : (
                      <span className={styles.muted}>Вывоз отмечает admin/staff</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon}>
                <Clock size={18} />
              </span>
              <h2>Рабочее время поддержки</h2>
            </div>
          </div>
          <p className={styles.hint}>Когда поддержка отвечает жильцам и как работает автоответ.</p>

          {supportError && <div className={styles.error}>{supportError}</div>}
          {supportSaved && <div className={styles.success}>{supportSaved}</div>}

          <form className={styles.form} onSubmit={handleSupportSave}>
            <div className={styles.fieldRow}>
              <label className={styles.field}>
                <span>Начало работы</span>
                <input
                  type="time"
                  className={styles.input}
                  value={supportForm.work_from}
                  onChange={(event) =>
                    setSupportForm({ ...supportForm, work_from: event.target.value })
                  }
                />
              </label>

              <label className={styles.field}>
                <span>Конец работы</span>
                <input
                  type="time"
                  className={styles.input}
                  value={supportForm.work_to}
                  onChange={(event) =>
                    setSupportForm({ ...supportForm, work_to: event.target.value })
                  }
                />
              </label>
            </div>

            <label className={styles.field}>
              <span>Часовой пояс</span>
              <input
                className={styles.input}
                value={supportForm.tz}
                placeholder="Europe/Moscow"
                onChange={(event) =>
                  setSupportForm({ ...supportForm, tz: event.target.value })
                }
              />
            </label>

            <label className={styles.field}>
              <span>Автоответ</span>
              <textarea
                className={styles.textarea}
                rows={3}
                value={supportForm.auto_reply}
                onChange={(event) =>
                  setSupportForm({ ...supportForm, auto_reply: event.target.value })
                }
              />
            </label>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={supportForm.auto_assign}
                onChange={(event) =>
                  setSupportForm({ ...supportForm, auto_assign: event.target.checked })
                }
              />
              <span>Автоматически назначать заявки</span>
            </label>

            <button type="submit" className={styles.primaryButton} disabled={supportSaving}>
              <Save size={16} />
              {supportSaving ? 'Сохранение...' : 'Сохранить'}
            </button>
          </form>
        </section>
      </div>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitle}>
            <span className={styles.cardIcon}>
              <History size={18} />
            </span>
            <h2>Журнал действий</h2>
          </div>
          <span className={styles.muted}>Загружено записей: {auditItems.length}</span>
        </div>

        <form className={styles.filterForm} onSubmit={handleAuditSubmit}>
          <label className={styles.filterField}>
            <span>Пользователь</span>
            {users.length > 0 ? (
              <select
                className={styles.select}
                value={auditDraft.user_id}
                onChange={(event) =>
                  setAuditDraft({ ...auditDraft, user_id: event.target.value })
                }
              >
                <option value="">Все</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name || user.login} (#{user.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                className={styles.input}
                placeholder="ID пользователя"
                value={auditDraft.user_id}
                onChange={(event) =>
                  setAuditDraft({ ...auditDraft, user_id: event.target.value })
                }
              />
            )}
          </label>

          <label className={styles.filterField}>
            <span>Действие</span>
            <input
              className={styles.input}
              placeholder="Например, threshold.put"
              value={auditDraft.action}
              onChange={(event) =>
                setAuditDraft({ ...auditDraft, action: event.target.value })
              }
            />
          </label>

          <label className={styles.filterField}>
            <span>С даты</span>
            <input
              type="date"
              className={styles.input}
              value={auditDraft.from}
              onChange={(event) =>
                setAuditDraft({ ...auditDraft, from: event.target.value })
              }
            />
          </label>

          <label className={styles.filterField}>
            <span>По дату</span>
            <input
              type="date"
              className={styles.input}
              value={auditDraft.to}
              onChange={(event) =>
                setAuditDraft({ ...auditDraft, to: event.target.value })
              }
            />
          </label>

          <div className={styles.filterActions}>
            <button type="submit" className={styles.primaryButton} disabled={auditLoading}>
              Применить
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleAuditReset}
              disabled={auditLoading}
            >
              Сбросить
            </button>
          </div>
        </form>

        {auditError && <div className={styles.error}>{auditError}</div>}

        {auditLoading && auditItems.length === 0 ? (
          <p className={styles.muted}>Загрузка журнала...</p>
        ) : auditItems.length === 0 ? (
          <p className={styles.muted}>Записей нет.</p>
        ) : (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Время</th>
                  <th>Пользователь</th>
                  <th>Действие</th>
                  <th>Детали</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {auditItems.map((item) => (
                  <tr key={item.id}>
                    <td>{formatDate(item.ts)}</td>
                    <td>
                      {item.user_id
                        ? userNames.get(item.user_id) ?? `Пользователь #${item.user_id}`
                        : 'Система'}
                    </td>
                    <td>
                      <span>{actionLabel(item.action)}</span>
                      <span className={styles.actionCode}>{item.action}</span>
                    </td>
                    <td className={styles.detailsCell}>{formatDetails(item.details)}</td>
                    <td>{item.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {auditCursor && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void loadAudit(true, auditCursor)}
            disabled={auditLoading}
          >
            {auditLoading ? 'Загрузка...' : 'Показать ещё'}
          </button>
        )}
      </section>
    </div>
  );
}

export default SettingsPage;
