import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import styles from './MonitoringPage.module.css';
import {
  getActiveAlarms,
  getBins,
  getBoards,
  getDebtors,
  getDevices,
  getDistrictState,
  getLighting,
  getParkingStats,
  getSocketUrl,
  getSummary,
  getThresholds,
  getWaterHistory,
  getWaterState,
  getWeather,
  setPump,
  setValve,
  putLighting,
  getRequests,
  type Alarm,
  type Board,
  type CommandResult,
  type Debtors,
  type Device,
  type DistrictState,
  type Lighting,
  type ParkingStats,
  type Summary,
  type WaterHistory,
  type WaterState,
  type Weather,
  type Threshold,
  type ServiceRequest,
} from '../api/monitoring';

function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ru-RU');
}

function formatWeather(state: Record<string, unknown> | undefined) {
  if (!state) return '—';

  const parts: string[] = [];

  const temp = state.temp;
  if (typeof temp === 'number') {
    parts.push(`${temp > 0 ? '+' : ''}${temp.toFixed(1)} °C`);
  }

  const humidity = state.humidity;
  if (typeof humidity === 'number') {
    parts.push(`влажность ${Math.round(humidity)}%`);
  }

  const pressure = state.pressure;
  if (typeof pressure === 'number') {
    parts.push(`давление ${Math.round(pressure)} мм рт. ст.`);
  }

  const wind = state.wind;
  if (typeof wind === 'number') {
    parts.push(`ветер ${wind.toFixed(1)} м/с`);
  }

  const known = new Set(['temp', 'humidity', 'pressure', 'wind', 'sim']);
  const extras = Object.entries(state).filter(([key]) => !known.has(key));
  if (extras.length > 0) {
    parts.push(...extras.map(([key, value]) => `${key}: ${formatValue(value)}`));
  }

  if (state.sim === true) {
    parts.push('демо');
  }

  return parts.length > 0 ? parts.join(' · ') : 'нет данных';
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatState(state: Record<string, unknown> | undefined) {
  if (!state) return '—';
  const entries = Object.entries(state);
  if (entries.length === 0) return 'нет данных';
  return entries.map(([key, value]) => `${key}: ${formatValue(value)}`).join(', ');
}

const OPEN_REQUEST_STATUSES = ['new', 'assigned', 'in_progress'];

const zoneNames: Record<string, string> = {
  water: 'Водопровод',
  yard: 'Двор',
  parking: 'Парковка',
  gate: 'Шлагбаум',
  entrance: 'Подъезд',
  flat: 'Квартиры',
};

function zoneName(zone: string) {
  return zoneNames[zone] ?? zone;
}

function formatGateway(gateway: Record<string, unknown>) {
  const parts = [gateway.online ? 'онлайн' : 'офлайн'];
  if (gateway.server) parts.push(`сервер: ${gateway.server}`);
  if (gateway.buffer !== null && gateway.buffer !== undefined) {
    parts.push(`буфер: ${gateway.buffer}`);
  }
  if (gateway.cpu_temp !== null && gateway.cpu_temp !== undefined) {
    parts.push(`CPU: ${gateway.cpu_temp} °C`);
  }
  if (gateway.uptime !== null && gateway.uptime !== undefined) {
    parts.push(`uptime: ${gateway.uptime}`);
  }
  return parts.join(', ');
}

function getCurrentRole() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw).role : null;
  } catch {
    return null;
  }
}

type ChartPoint = {
  ts: string;
  value: number;
};

type SocketMessage = {
  type: string;
  data?: Record<string, unknown>;
  ts?: string;
};

function formatChartTime(value: string) {
  return new Date(value).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Chart({
  points,
  thresholds,
}: {
  points: ChartPoint[];
  thresholds?: Threshold | null;
}) {
  if (points.length === 0) return <p className={styles.empty}>Нет данных.</p>;

  const width = 600;
  const height = 140;
  const pad = 6;

  const values = points.map((point) => point.value);
  const thresholdValues: number[] = [];
  if (thresholds?.warning != null) thresholdValues.push(thresholds.warning);
  if (thresholds?.critical != null) thresholdValues.push(thresholds.critical);

  const allValues = values.concat(thresholdValues);
  const min = Math.min(...allValues);
  const max = Math.max(...allValues);
  const range = max - min || 1;

  const yOf = (value: number) =>
    height - pad - ((value - min) / range) * (height - pad * 2);

  const coords = points.map((point, index) => ({
    x: pad + (index / Math.max(points.length - 1, 1)) * (width - pad * 2),
    y: yOf(point.value),
  }));

  const formatNumber = (value: number) =>
    Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2);

  const lines: Array<{ value: number; color: string; label: string; key: string }> = [];
  if (thresholds?.warning != null) {
    lines.push({ value: thresholds.warning, color: '#F59E0B', label: 'порог', key: 'warn' });
  }
  if (thresholds?.critical != null) {
    lines.push({ value: thresholds.critical, color: '#EF4444', label: 'критич.', key: 'crit' });
  }

  return (
    <div className={styles.chartRow}>
      <div className={styles.chartScale}>
        <span>{formatNumber(max)}</span>
        <span>{formatNumber(min)}</span>
      </div>
      <div className={styles.chartMain}>
        <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          {[0, 1, 2, 3].map((line) => (
            <line
              key={line}
              x1={pad}
              x2={width - pad}
              y1={pad + (line * (height - pad * 2)) / 3}
              y2={pad + (line * (height - pad * 2)) / 3}
              stroke="#ECECF3"
              strokeWidth="1"
            />
          ))}
          {lines.map((t) => (
            <line
              key={t.key}
              x1={pad}
              x2={width - pad}
              y1={yOf(t.value)}
              y2={yOf(t.value)}
              stroke={t.color}
              strokeWidth="1"
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polyline
            points={coords.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none"
            stroke="var(--primary-color)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          {coords.length === 1 && (
            <circle cx={coords[0].x} cy={coords[0].y} r="4" fill="var(--primary-color)" />
          )}
        </svg>
        <div className={styles.chartTimes}>
          <span>{formatChartTime(points[0].ts)}</span>
          <span>{formatChartTime(points[points.length - 1].ts)}</span>
        </div>
        {lines.length > 0 && (
          <div style={{ display: 'flex', gap: 12, fontSize: 12, marginTop: 4, justifyContent: 'flex-end' }}>
            {lines.map((t) => (
              <span key={t.key} style={{ color: t.color }}>
                — {t.label} {formatNumber(t.value)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


function MonitoringPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [water, setWater] = useState<WaterState | null>(null);
  const [waterHistory, setWaterHistory] = useState<WaterHistory | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [district, setDistrict] = useState<DistrictState | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [bins, setBins] = useState<Device[]>([]);
  const [lighting, setLighting] = useState<Lighting | null>(null);
  const [debtors, setDebtors] = useState<Debtors | null>(null);
  const [parkingStats, setParkingStats] = useState<ParkingStats | null>(null);
  const [thresholds, setThresholds] = useState<Threshold[]>([]);
  const [socketOnline, setSocketOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [zoneFilter, setZoneFilter] = useState('all');
  const [pumpPower, setPumpPower] = useState(60);
  const [commandBusy, setCommandBusy] = useState(false);
  const [commandStatus, setCommandStatus] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [openRequests, setOpenRequests] = useState<ServiceRequest[]>([]);

  const [lightingEdit, setLightingEdit] = useState<{
    mode: 'auto' | 'manual' | 'schedule';
    on: string;
    off: string;
  }>({ mode: 'auto', on: '18:00', off: '07:00' });
  const [lightingBusy, setLightingBusy] = useState(false);

  const saveLighting = async () => {
    setLightingBusy(true);
    try {
      const updated = await putLighting({
        mode: lightingEdit.mode,
        schedule: { on: lightingEdit.on, off: lightingEdit.off },
      });
      setLighting(updated);
      setLightingEdit({
        mode: (updated.mode as 'auto' | 'manual' | 'schedule') ?? 'auto',
        on: updated.schedule?.on ?? '18:00',
        off: updated.schedule?.off ?? '07:00',
      });
      setCommandStatus({ text: 'Настройки фонарей сохранены', error: false });
    } catch (err) {
      setCommandStatus({
        text: err instanceof Error ? err.message : 'Не удалось сохранить фонари',
        error: true,
      });
    } finally {
      setLightingBusy(false);
    }
  };

  const [pendingCommand, setPendingCommand] = useState<{
    text: string;
    run: () => Promise<void>;
  } | null>(null);

  const askConfirmation = (text: string, run: () => Promise<void>) => {
    setPendingCommand({ text, run });
  };

  const confirmPending = async () => {
    if (!pendingCommand) return;
    const action = pendingCommand.run;
    setPendingCommand(null);
    await action();
  };


  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [
        summaryData,
        alarmsData,
        waterData,
        historyData,
        devicesData,
        boardsData,
        districtData,
        weatherData,
        binsData,
        lightingData,
        debtorsData,
        parkingStatsData,
        thresholdsData,
        requestsData,
      ] = await Promise.all([
        getSummary(),
        getActiveAlarms(),
        getWaterState(),
        getWaterHistory(),
        getDevices(),
        getBoards(),
        getDistrictState(),
        getWeather(),
        getBins(),
        getLighting(),
        getDebtors(),
        getParkingStats(),
        getThresholds(),
        getRequests({ limit: 50 }).catch(
          () => ({ items: [] as ServiceRequest[], next_cursor: null }),
        ),       
      ]);

      setSummary(summaryData);
      setAlarms(alarmsData.items);
      setWater(waterData);
      setWaterHistory(historyData);
      setDevices(devicesData.items);
      setBoards(boardsData.items);
      setDistrict(districtData);
      setWeather(weatherData);
      setBins(binsData.items);
      setLighting(lightingData);
      setLightingEdit({
        mode: (lightingData.mode as 'auto' | 'manual' | 'schedule') ?? 'auto',
        on: lightingData.schedule?.on ?? '18:00',
        off: lightingData.schedule?.off ?? '07:00',
      });

      setDebtors(debtorsData);
      setParkingStats(parkingStatsData);
      setThresholds(thresholdsData.items);
      setOpenRequests(
        requestsData.items.filter((req) => OPEN_REQUEST_STATUSES.includes(req.status)),
      );

      setUpdatedAt(new Date());
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialTimer = setTimeout(loadData, 0);
    const timer = setInterval(loadData, 30000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [loadData]);

  const handleSocketMessage = useCallback((message: SocketMessage) => {
    const data = message.data ?? {};
    const ts = message.ts ?? new Date().toISOString();

    if (message.type === 'device.state') {
      const deviceId = String(data.device_id ?? '');
      const state = (data.state ?? {}) as Record<string, unknown>;
      if (!deviceId) return;

      const update = (list: Device[]) =>
        list.map((device) =>
          device.id === deviceId ? { ...device, state, online: true, last_seen: ts } : device,
        );

      setDevices((prev) => update(prev));
      setBins((prev) => update(prev));
      setWater((prev) => (prev ? { ...prev, devices: update(prev.devices) } : prev));
      setDistrict((prev) =>
        prev
          ? {
              ...prev,
              entrance: update(prev.entrance),
              gate: update(prev.gate),
              parking: update(prev.parking),
              yard: update(prev.yard),
              water: update(prev.water),
            }
          : prev,
      );

      if (deviceId === 'yard.weather') {
        setWeather({ state, ts });
      }

      const addPoint = (points: Array<{ ts: string; avg: number }> | undefined, value: number) => {
        const list = [...(points ?? [])];
        const last = list[list.length - 1];
        if (last && new Date(ts).getTime() - new Date(last.ts).getTime() < 60000) {
          list[list.length - 1] = { ts: last.ts, avg: Math.round(value * 100) / 100 };
        } else {
          list.push({ ts, avg: Math.round(value * 100) / 100 });
        }
        return list.slice(-100);
      };

      if (deviceId === 'water.pressure' && typeof state.bar === 'number') {
        setWaterHistory((prev) => ({
          bar: addPoint(prev?.bar, state.bar as number),
          lpm: prev?.lpm ?? [],
        }));
      }

      if (deviceId === 'water.flow' && typeof state.lpm === 'number') {
        setWaterHistory((prev) => ({
          bar: prev?.bar ?? [],
          lpm: addPoint(prev?.lpm, state.lpm as number),
        }));
      }

      setUpdatedAt(new Date());
      return;
    }

    if (message.type === 'gateway.status') {
      setDistrict((prev) => (prev ? { ...prev, gateway: data } : prev));
      return;
    }

    if (message.type === 'board.status') {
      const boardId = String(data.board_id ?? '');
      setBoards((prev) =>
        prev.map((board) =>
          board.id === boardId ? { ...board, online: Boolean(data.online) } : board,
        ),
      );
      return;
    }

    if (message.type === 'parking.spot') {
      const spotId = String(data.spot_id ?? '');
      const occupied = Boolean(data.occupied);
      setDistrict((prev) => {
        if (!prev) return prev;
        const parkingSpots = prev.parking_spots.map((spot) =>
          spot.id === spotId ? { ...spot, occupied } : spot,
        );
        return {
          ...prev,
          parking_spots: parkingSpots,
          parking_free: parkingSpots.filter((spot) => !spot.occupied).length,
        };
      });
      return;
    }

    if (message.type === 'alarm.created' || message.type === 'alarm.updated') {
      const alarm = data as unknown as Alarm;
      setAlarms((prev) => {
        const others = prev.filter((item) => item.id !== alarm.id);
        if (alarm.status !== 'active') return others;
        return [alarm, ...others].slice(0, 10);
      });
      return;
    }

    if (message.type === 'command.result') {
      const status = String(data.status ?? '');
      if (status === 'done') {
        setCommandStatus({ text: 'Устройство выполнило команду.', error: false });
      } else if (status === 'failed' || status === 'timeout') {
        setCommandStatus({
          text: `Устройство не выполнило команду: ${String(data.error ?? status)}`,
          error: true,
        });
      }
      setCommandBusy(false);
    }
  }, []);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(getSocketUrl());

      socket.onopen = () => {
        setSocketOnline(true);
        socket?.send(JSON.stringify({ type: 'subscribe', channels: ['district', 'alarms'] }));
      };

      socket.onmessage = (event) => {
        try {
          handleSocketMessage(JSON.parse(event.data) as SocketMessage);
        } catch {
          // Игнорируем сообщения, которые не смогли разобрать.
        }
      };

      socket.onclose = () => {
        setSocketOnline(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [handleSocketMessage]);

  const isAdmin = getCurrentRole() === 'admin';

  const runCommand = async (send: () => Promise<CommandResult>, successText: string) => {
    setCommandBusy(true);
    setCommandStatus(null);

    try {
      const result = await send();
      if (result.status === 'failed') {
        setCommandStatus({
          text: 'Команда не дошла до устройства: MQTT-брокер недоступен.',
          error: true,
        });
      } else {
        setCommandStatus({ text: `${successText}. Команда отправлена.`, error: false });
      }
      await loadData();
    } catch (err) {
      setCommandStatus({
        text: err instanceof Error ? err.message : 'Не удалось отправить команду',
        error: true,
      });
    } finally {
      setCommandBusy(false);
    }
  };

  const totalDebt = debtors?.items.reduce((sum, item) => sum + item.debt, 0) ?? 0;
  const parkingTotal = district?.parking_spots.length ?? 0;
  const barrier =
    district?.gate.find((device) => device.id === 'gate.barrier') ??
    district?.gate.find((device) => device.type === 'barrier');
  const zones = [...new Set(devices.map((device) => device.zone))];
  const visibleDevices =
    zoneFilter === 'all' ? devices : devices.filter((device) => device.zone === zoneFilter);
  const parkingPoints = (parkingStats?.points ?? [])
    .filter((point) => point.occupancy !== null)
    .map((point) => ({ ts: point.ts, value: Math.round((point.occupancy ?? 0) * 100) }));


  const findThreshold = (metric: string) =>
    thresholds.find((t) => t.metric === metric) ?? null;
  return (
    <div className={styles.page}>
      {pendingCommand && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
        }}>
          <div style={{
            background: '#fff', padding: 24, borderRadius: 12,
            minWidth: 320, maxWidth: 420, boxShadow: '0 10px 40px rgba(0,0,0,0.2)',
          }}>
            <p style={{ marginBottom: 20 }}>{pendingCommand.text}</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className={styles.controlButton} onClick={() => setPendingCommand(null)}>
                Отмена
              </button>
              <button className={styles.controlButton} onClick={confirmPending}>
                Подтвердить
              </button>
            </div>
          </div>
        </div>
      )}
      <header className={styles.header}>
        <div>
          <h1>Мониторинг</h1>
          <p>Сводка по ЖК и состояние оборудования</p>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.muted}>
            Обновлено: {updatedAt ? updatedAt.toLocaleTimeString('ru-RU') : '—'}
          </span>
          <span className={socketOnline ? styles.badgeOk : styles.badgeOff}>
            live: {socketOnline ? 'онлайн' : 'офлайн'}
          </span>
          <button className={styles.refreshButton} onClick={loadData} disabled={loading}>
            <RefreshCw size={16} />
            {loading ? 'Обновление...' : 'Обновить'}
          </button>
        </div>
      </header>

      {error && <div className={styles.error}>{error}</div>}

      <section className={styles.kpiGrid}>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Активные аварии</span>
          <strong className={styles.kpiValue}>{alarms.length}</strong>
        </div>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Заявки за 30 дней</span>
          <strong className={styles.kpiValue}>{summary?.requests.total ?? '—'}</strong>
        </div>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Среднее решение</span>
          <strong className={styles.kpiValue}>
            {summary?.requests.avg_resolution_hours != null
              ? `${summary.requests.avg_resolution_hours} ч`
              : '—'}
          </strong>
        </div>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Свободно парковок</span>
          <strong className={styles.kpiValue}>
            {district ? `${district.parking_free} / ${parkingTotal}` : '—'}
          </strong>
        </div>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Долги жильцов</span>
          <strong className={styles.kpiValue}>{debtors ? `${totalDebt.toFixed(2)} ₽` : '—'}</strong>
        </div>
        <div className={styles.card}>
          <span className={styles.kpiLabel}>Расход воды за 30 дней</span>
          <strong className={styles.kpiValue}>{summary ? `${summary.water_m3} м³` : '—'}</strong>
        </div>
      </section>

      

      <section className={styles.card}>
        <h2>Активные аварии</h2>
        {alarms.length === 0 ? (
          <p className={styles.empty}>Активных аварий нет.</p>
        ) : (
          <ul className={styles.list}>
            {alarms.map((alarm) => (
              <li key={alarm.id} className={styles.listItem}>
                <div>
                  <strong>{alarm.type}</strong>
                  <span className={styles.muted}>
                    {alarm.zone} · {alarm.device_id}
                  </span>
                </div>
                <div className={styles.listRight}>
                  <span className={styles.badgeDanger}>{alarm.level}</span>
                  <span className={styles.muted}>{formatDate(alarm.created_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card}>
        <h2>Открытые заявки и обращения</h2>
        {openRequests.length === 0 ? (
          <p className={styles.empty}>Открытых заявок нет.</p>
        ) : (
          <ul className={styles.list}>
            {openRequests.map((req) => (
              <li key={req.id} className={styles.listItem}>
                <div>
                  <strong>Заявка №{req.id}</strong>
                  <span className={styles.muted}>
                    {req.description
                      ? req.description.length > 120
                        ? `${req.description.slice(0, 120)}…`
                        : req.description
                      : '—'}
                  </span>
                </div>
                <div className={styles.listRight}>
                  <span className={styles.badgeOff}>{req.status}</span>
                  <span className={styles.muted}>{formatDate(req.created_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card}>
        <h2>Водопровод</h2>

        {isAdmin && (
          <div className={styles.controls}>
            <div className={styles.controlRow}>
              <strong>Насос</strong>
              <button
                className={styles.controlButton}
                disabled={commandBusy}
                onClick={() =>
                  askConfirmation(
                    `Включить насос с мощностью ${pumpPower}%?`,
                    () => runCommand(() => setPump(true, pumpPower), 'Насос включён'),
                  )
                }
              >
                Включить
              </button>
              <button
                className={styles.controlButton}
                disabled={commandBusy}
                onClick={() =>
                  askConfirmation(
                    'Выключить насос?',
                    () => runCommand(() => setPump(false), 'Насос выключен'),
                  )
                }
              >
                Выключить
              </button>
              <span>Мощность</span>
              <input
                className={styles.powerInput}
                type="number"
                min={0}
                max={100}
                value={pumpPower}
                onChange={(event) => setPumpPower(Number(event.target.value))}
              />
              <span>%</span>
            </div>

            <div className={styles.controlRow}>
              <strong>Задвижка</strong>
              <button
                className={styles.controlButton}
                disabled={commandBusy}
                onClick={() =>
                  askConfirmation(
                    'Открыть задвижку?',
                    () => runCommand(() => setValve(true), 'Задвижка открыта'),
                  )
                }
              >
                Открыть
              </button>
              <button
                className={styles.controlButton}
                disabled={commandBusy}
                onClick={() =>
                  askConfirmation(
                    'Закрыть задвижку?',
                    () => runCommand(() => setValve(false), 'Задвижка закрыта'),
                  )
                }
              >
                Закрыть
              </button>
            </div>

            {commandStatus && (
              <p className={commandStatus.error ? styles.error : styles.muted}>
                {commandStatus.text}
              </p>
            )}
          </div>
        )}

        <div className={styles.twoColumns}>
          <div>
            <h3>Оборудование</h3>
            {water?.devices.length ? (
              <ul className={styles.list}>
                {water.devices.map((device) => (
                  <li key={device.id} className={styles.listItem}>
                    <div>
                      <strong>{device.name}</strong>
                      <span className={styles.muted}>{formatState(device.state)}</span>
                    </div>
                    <span className={device.online ? styles.badgeOk : styles.badgeOff}>
                      {device.online ? 'онлайн' : 'офлайн'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>Нет данных.</p>
            )}
          </div>

          <div>
            <h3>Давление, бар</h3>
            <Chart
              points={(waterHistory?.bar ?? []).map((p) => ({ ts: p.ts, value: p.avg }))}
              thresholds={findThreshold('bar')}
            />
            <h3>Расход, л/мин</h3>
            <Chart
              points={(waterHistory?.lpm ?? []).map((p) => ({ ts: p.ts, value: p.avg }))}
              thresholds={findThreshold('lpm')}
            />
          </div>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Устройства</h2>
          <select
            className={styles.select}
            value={zoneFilter}
            onChange={(event) => setZoneFilter(event.target.value)}
          >
            <option value="all">Все зоны</option>
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zoneName(zone)}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Название</th>
                <th>Зона</th>
                <th>Тип</th>
                <th>Плата</th>
                <th>Статус</th>
                <th>Последняя связь</th>
                <th>Состояние</th>
              </tr>
            </thead>
            <tbody>
              {visibleDevices.map((device) => (
                <tr key={device.id}>
                  <td>{device.name}</td>
                  <td>{zoneName(device.zone)}</td>
                  <td>{device.type}</td>
                  <td>{device.board_id}</td>
                  <td>
                    <span className={device.online ? styles.badgeOk : styles.badgeOff}>
                      {device.online ? 'онлайн' : 'офлайн'}
                    </span>
                  </td>
                  <td>{formatDate(device.last_seen)}</td>
                  <td className={styles.stateCell}>{formatState(device.state)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {visibleDevices.length === 0 && <p className={styles.empty}>Устройств нет.</p>}

        <h3>Платы</h3>
        <div className={styles.boardList}>
          {boards.length === 0 && <span className={styles.empty}>Нет данных.</span>}
          {boards.map((board) => (
            <span key={board.id} className={styles.boardItem}>
              {board.id} · {board.online ? 'онлайн' : 'офлайн'} · fw {board.fw || '—'}
            </span>
          ))}
        </div>
      </section>

      <section className={styles.card}>
        <h2>Район</h2>
        <div className={styles.infoGrid}>
          <div className={styles.infoItem}>
            <span>Шлагбаум</span>
            <strong>{barrier ? formatState(barrier.state) : '—'}</strong>
          </div>
          <div className={styles.infoItem}>
            <span>Парковка</span>
            <strong>
              {district ? `свободно ${district.parking_free} из ${parkingTotal}` : '—'}
            </strong>
          </div>
          <div className={styles.infoItem}>
            <span>Погода во дворе</span>
            <strong>{formatWeather(weather?.state)}</strong>
          </div>
          <div className={styles.infoItem}>
            <span>Фонари</span>
            <strong>
              {lighting
                ? `${lighting.mode}, ${lighting.schedule.on}–${lighting.schedule.off}`
                : '—'}
            </strong>
          </div>
          <div className={styles.infoItem}>
            <span>Шлюз</span>
            <strong>{district ? formatGateway(district.gateway) : '—'}</strong>
          </div>
        </div>


        {isAdmin && lighting && (
          <div className={styles.controls} style={{ marginTop: 12 }}>
            <div className={styles.controlRow}>
              <strong>Режим фонарей</strong>
              <select
                className={styles.select}
                value={lightingEdit.mode}
                onChange={(e) =>
                  setLightingEdit({ ...lightingEdit, mode: e.target.value as 'auto' | 'manual' | 'schedule' })
                }
                disabled={lightingBusy}
              >
                <option value="auto">Авто</option>
                <option value="manual">Вручную</option>
                <option value="schedule">Расписание</option>
              </select>
              <span>вкл</span>
              <input
                type="time"
                value={lightingEdit.on}
                onChange={(e) => setLightingEdit({ ...lightingEdit, on: e.target.value })}
                disabled={lightingBusy || lightingEdit.mode !== 'schedule'}
              />
              <span>выкл</span>
              <input
                type="time"
                value={lightingEdit.off}
                onChange={(e) => setLightingEdit({ ...lightingEdit, off: e.target.value })}
                disabled={lightingBusy || lightingEdit.mode !== 'schedule'}
              />
              <button className={styles.controlButton} onClick={saveLighting} disabled={lightingBusy}>
                Применить
              </button>
            </div>
          </div>
        )}



        <h3>Заполненность парковки, %</h3>
        <Chart points={parkingPoints} />

        <h3>Контейнеры</h3>
        {bins.length === 0 ? (
          <p className={styles.empty}>Нет данных.</p>
        ) : (
          <ul className={styles.list}>
            {bins.map((bin) => (
              <li key={bin.id} className={styles.listItem}>
                <div>
                  <strong>{bin.name}</strong>
                  <span className={styles.muted}>{bin.online ? 'онлайн' : 'офлайн'}</span>
                </div>
                <strong>{String(bin.state.fill ?? '—')}%</strong>
              </li>
            ))}
          </ul>
        )}

        <h3>Должники</h3>
          {!debtors || debtors.items.length === 0 ? (
            <p className={styles.empty}>Задолженностей нет.</p>
          ) : (
            <ul className={styles.list}>
              {debtors.items.map((d) => (
                <li key={d.apartment_id} className={styles.listItem}>
                  <div>
                    <strong>Кв. {d.number}</strong>
                    <span className={styles.muted}>
                      {d.residents.length > 0 ? d.residents.join(', ') : '—'}
                    </span>
                  </div>
                  <strong style={{ color: 'var(--danger-color, #EF4444)' }}>
                    {d.debt.toFixed(2)} ₽
                  </strong>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}

export default MonitoringPage;
