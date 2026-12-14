import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Inbox,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import {
  assignTicket,
  createSupportTemplate,
  deleteSupportTemplate,
  getSupportCategories,
  getSupportStats,
  getSupportTemplates,
  getTicketMessages,
  getTickets,
  patchSupportTemplate,
  resolveTicket,
  sendTicketMessage,
  takeTicket,
  ticketToRequest,
} from '../api/support';
import type {
  SupportCategory,
  SupportMessage,
  SupportStats,
  SupportTemplate,
  SupportTicket,
} from '../api/support';
import { getAccounts, getApartmentDetail } from '../api/access';
import type { Account, ApartmentDetail } from '../api/access';
import { getApartments, getBuildings, getResidents } from '../api/reports';
import type { Apartment, Building, Resident } from '../api/reports';
import { createIncident } from '../api/incidents';
import { getSocketUrl } from '../api/monitoring';
import styles from './SupportPage.module.css';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

type Tab = 'queue' | 'templates';
type QueueFilter = 'all' | 'open' | 'mine' | 'in_progress' | 'resolved';

const STATUS_LABELS: Record<string, string> = {
  open: 'Новое',
  in_progress: 'В работе',
  resolved: 'Решено',
  closed: 'Закрыто',
};

const FILTERS: Array<{ id: QueueFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'open', label: 'Новые' },
  { id: 'mine', label: 'Мои' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'resolved', label: 'Решённые' },
];

const EMPTY_TEMPLATE = { title: '', text: '' };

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

function formatDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return '—';
  if (seconds < 60) return `${Math.round(seconds)} с`;

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} мин`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

function truncate(text: string, max = 90) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function statusLabel(status: string | null) {
  if (!status) return 'Без статуса';
  return STATUS_LABELS[status] ?? status;
}

function SupportPage() {
  const user = useMemo(() => readCurrentUser(), []);
  const role = user?.role ?? '';
  const canUse = role === 'admin' || role === 'support';
  const isAdmin = role === 'admin';
  const isSupport = role === 'support';

  const [tab, setTab] = useState<Tab>('queue');
  const [filter, setFilter] = useState<QueueFilter>('all');

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSaved, setActionSaved] = useState<string | null>(null);

  const [residents, setResidents] = useState<Resident[]>([]);
  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [operators, setOperators] = useState<Account[]>([]);
  const [apartmentDetail, setApartmentDetail] = useState<ApartmentDetail | null>(null);
  const [assigneeId, setAssigneeId] = useState('');

  const [stats, setStats] = useState<SupportStats | null>(null);

  const [templates, setTemplates] = useState<SupportTemplate[]>([]);
  const [templateForm, setTemplateForm] = useState(EMPTY_TEMPLATE);
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateSaved, setTemplateSaved] = useState<string | null>(null);

  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [toRequestOpen, setToRequestOpen] = useState(false);
  const [toRequestCategory, setToRequestCategory] = useState('');
  const [toRequestDescription, setToRequestDescription] = useState('');

  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentTitle, setIncidentTitle] = useState('');
  const [incidentDescription, setIncidentDescription] = useState('');
  const [incidentLevel, setIncidentLevel] = useState('warning');

  const [socketOnline, setSocketOnline] = useState(false);

  const selected = useMemo(
    () => tickets.find((ticket) => ticket.id === selectedId) ?? null,
    [tickets, selectedId],
  );

  const selectedIdRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const resetDetailState = useCallback(() => {
    setMessages([]);
    setMessagesError(null);
    setMessagesLoading(true);
    setActionError(null);
    setActionSaved(null);
    setDraft('');
    setToRequestOpen(false);
    setToRequestCategory('');
    setToRequestDescription('');
    setIncidentOpen(false);
    setIncidentTitle('');
    setIncidentDescription('');
    setIncidentLevel('warning');
    setAssigneeId('');
  }, []);

  const loadTickets = useCallback(async () => {
    if (!canUse) return;

    const params =
      filter === 'mine'
        ? { assignee: 'me' }
        : filter === 'all'
          ? {}
          : { status: filter };

    try {
      const data = await getTickets(params);

      setTickets(data.items);
      setTicketsError(null);

      const current = selectedIdRef.current;
      const next =
        current !== null && data.items.some((ticket) => ticket.id === current)
          ? current
          : data.items[0]?.id ?? null;

      if (next !== current) {
        resetDetailState();
      }
      setSelectedId(next);
    } catch (err) {
      setTicketsError(errorText(err));
      setTickets([]);
      resetDetailState();
      setMessagesLoading(false);
      setSelectedId(null);
    } finally {
      setTicketsLoading(false);
    }
  }, [canUse, filter, resetDetailState]);

  const loadMessages = useCallback(async (ticketId: number) => {
    try {
      const data = await getTicketMessages(ticketId);
      setMessages(data.items);
      setMessagesError(null);
    } catch (err) {
      setMessagesError(errorText(err));
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      setStats(await getSupportStats());
    } catch {
      // Keep the previous statistics when the request fails.
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTickets();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadTickets]);

  useEffect(() => {
    if (!canUse) return;

    let cancelled = false;

    void (async () => {
      const results = await Promise.allSettled([
        getResidents(),
        getApartments(),
        getBuildings(),
        getSupportStats(),
        getSupportTemplates(),
        getSupportCategories(),
        isAdmin ? getAccounts({ role: 'support' }) : Promise.resolve(null),
      ]);

      if (cancelled) return;

      const [
        residentsResult,
        apartmentsResult,
        buildingsResult,
        statsResult,
        templatesResult,
        categoriesResult,
        operatorsResult,
      ] = results;

      if (residentsResult.status === 'fulfilled') setResidents(residentsResult.value.items);
      if (apartmentsResult.status === 'fulfilled') setApartments(apartmentsResult.value.items);
      if (buildingsResult.status === 'fulfilled') setBuildings(buildingsResult.value.items);
      if (statsResult.status === 'fulfilled') setStats(statsResult.value);
      if (templatesResult.status === 'fulfilled') setTemplates(templatesResult.value.items);
      if (categoriesResult.status === 'fulfilled') setCategories(categoriesResult.value.items);
      if (operatorsResult.status === 'fulfilled' && operatorsResult.value) {
        setOperators(operatorsResult.value.items);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [canUse, isAdmin]);

  useEffect(() => {
    if (selectedId === null) return;

    const timer = window.setTimeout(() => {
      void loadMessages(selectedId);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [selectedId, loadMessages]);

  const handleSelectTicket = (ticketId: number) => {
    if (ticketId === selectedId) return;
    resetDetailState();
    setSelectedId(ticketId);
  };

  const selectedApartmentId = selected?.apartment_id ?? null;

  useEffect(() => {
    if (!selectedApartmentId) return;

    let cancelled = false;

    void getApartmentDetail(selectedApartmentId)
      .then((detail) => {
        if (!cancelled) setApartmentDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setApartmentDetail(null);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedApartmentId]);

  useEffect(() => {
    if (!canUse) return;

    let socket: WebSocket | null = null;

    try {
      socket = new WebSocket(getSocketUrl());
    } catch {
      return;
    }

    socket.onopen = () => {
      setSocketOnline(true);
      socket?.send(JSON.stringify({ type: 'subscribe', channels: ['support', 'chats'] }));
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(String(event.data)) as {
          type?: string;
          data?: { id?: number; chat_id?: number };
        };

        if (payload.type === 'support.ticket') {
          void loadTickets();
          void refreshStats();
          if (payload.data?.id && payload.data.id === selectedIdRef.current) {
            void loadMessages(payload.data.id);
          }
        }

        if (payload.type === 'chat.message' && payload.data?.chat_id === selectedIdRef.current) {
          void loadMessages(payload.data.chat_id);
        }
      } catch {
        // Ignore malformed WebSocket events.
      }
    };

    socket.onclose = () => setSocketOnline(false);
    socket.onerror = () => setSocketOnline(false);

    return () => {
      socket?.close();
    };
  }, [canUse, loadTickets, loadMessages, refreshStats]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  const buildingById = useMemo(
    () => new Map(buildings.map((building) => [building.id, building])),
    [buildings],
  );
  const apartmentById = useMemo(
    () => new Map(apartments.map((apartment) => [apartment.id, apartment])),
    [apartments],
  );
  const residentById = useMemo(
    () => new Map(residents.map((resident) => [resident.id, resident])),
    [residents],
  );

  const apartmentLabel = (apartmentId: number | null) => {
    if (apartmentId === null) return 'Без квартиры';
    const apartment = apartmentById.get(apartmentId);
    if (!apartment) return `Квартира #${apartmentId}`;
    const building = buildingById.get(apartment.building_id);
    return `${building?.name ?? `Дом ${apartment.building_id}`}, кв. ${apartment.number}`;
  };

  const memberName = (ticket: SupportTicket, userId: number | null) => {
    if (userId === null) return 'Не назначен';
    if (userId === user?.id) return 'Вы';

    return (
      residentById.get(userId)?.name ||
      ticket.members.find((member) => member.user_id === userId)?.name ||
      `Пользователь #${userId}`
    );
  };

  const ticketResident = (ticket: SupportTicket) => {
    const candidate = ticket.members.find(
      (member) => member.user_id !== ticket.assignee_id && residentById.has(member.user_id),
    );
    if (candidate) return candidate.name || `Жилец #${candidate.user_id}`;

    const fallback = ticket.members.find((member) => member.user_id !== ticket.assignee_id);
    return fallback?.name || 'Жилец';
  };

  const operatorOptions = useMemo(() => {
    const map = new Map<number, string>();

    if (isAdmin) {
      for (const operator of operators) {
        map.set(operator.id, operator.name || operator.login);
      }
      return [...map.entries()].map(([id, name]) => ({ id, name }));
    }

    for (const ticket of tickets) {
      for (const member of ticket.members) {
        if (member.user_id === user?.id) continue;
        if (residentById.has(member.user_id)) continue;
        map.set(member.user_id, member.name || `Оператор #${member.user_id}`);
      }
    }

    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [isAdmin, operators, tickets, residentById, user?.id]);

  const statusClass = (status: string | null) =>
    status === 'resolved'
      ? styles.badgeResolved
      : status === 'in_progress'
        ? styles.badgeProgress
        : styles.badgeOpen;

  const runAction = async (action: () => Promise<unknown>, successText: string) => {
    setActionError(null);
    setActionSaved(null);
    setActing(true);

    try {
      await action();
      setActionSaved(successText);
      await loadTickets();
      await refreshStats();
      if (selectedIdRef.current !== null) {
        await loadMessages(selectedIdRef.current);
      }
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setActing(false);
    }
  };

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !draft.trim()) return;

    setSending(true);
    setActionError(null);
    setActionSaved(null);

    try {
      await sendTicketMessage(selected.id, draft.trim());
      setDraft('');
      await loadMessages(selected.id);
      await loadTickets();
      await refreshStats();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  const handleTake = () => {
    if (!selected) return;
    void runAction(() => takeTicket(selected.id), 'Обращение взято в работу.');
  };

  const handleResolve = () => {
    if (!selected) return;
    void runAction(() => resolveTicket(selected.id), 'Обращение отмечено решённым.');
  };

  const handleAssign = () => {
    if (!selected) return;
    if (!assigneeId) {
      setActionError('Выберите оператора.');
      return;
    }
    void runAction(
      () => assignTicket(selected.id, Number(assigneeId)),
      'Обращение передано оператору.',
    );
  };

  const handleToRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;

    setActing(true);
    setActionError(null);
    setActionSaved(null);

    try {
      const result = await ticketToRequest(selected.id, {
        category_id: toRequestCategory ? Number(toRequestCategory) : undefined,
        description: toRequestDescription.trim() || undefined,
      });
      setActionSaved(`Заявка №${result.id} создана.`);
      setToRequestOpen(false);
      setToRequestCategory('');
      setToRequestDescription('');
      await loadTickets();
      await refreshStats();
      await loadMessages(selected.id);
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setActing(false);
    }
  };

  const handleCreateIncident = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;

    const title = incidentTitle.trim();
    if (!title) {
      setActionError('Укажите заголовок инцидента.');
      return;
    }

    setActing(true);
    setActionError(null);
    setActionSaved(null);

    try {
      const apartment = selected.apartment_id
        ? apartmentById.get(selected.apartment_id)
        : null;
      await createIncident({
        title,
        description: incidentDescription.trim() || undefined,
        building_id: apartment?.building_id,
        level: incidentLevel,
      });
      setActionSaved('Инцидент создан.');
      setIncidentOpen(false);
      setIncidentTitle('');
      setIncidentDescription('');
      setIncidentLevel('warning');
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setActing(false);
    }
  };

  const reloadTemplates = useCallback(async () => {
    try {
      const data = await getSupportTemplates();
      setTemplates(data.items);
    } catch (err) {
      setTemplateError(errorText(err));
    }
  }, []);

  const handleTemplateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const title = templateForm.title.trim();
    const text = templateForm.text.trim();
    if (!title || !text) {
      setTemplateError('Заполните заголовок и текст шаблона.');
      return;
    }

    setTemplateError(null);
    setTemplateSaved(null);

    try {
      if (editingTemplateId === null) {
        await createSupportTemplate({ title, text });
        setTemplateSaved('Шаблон создан.');
      } else {
        await patchSupportTemplate(editingTemplateId, { title, text });
        setTemplateSaved('Шаблон обновлён.');
      }

      setTemplateForm(EMPTY_TEMPLATE);
      setEditingTemplateId(null);
      await reloadTemplates();
    } catch (err) {
      setTemplateError(errorText(err));
    }
  };

  const handleDeleteTemplate = async (templateId: number) => {
    if (!window.confirm('Удалить шаблон ответа?')) return;

    setTemplateError(null);
    setTemplateSaved(null);

    try {
      await deleteSupportTemplate(templateId);
      if (editingTemplateId === templateId) {
        setEditingTemplateId(null);
        setTemplateForm(EMPTY_TEMPLATE);
      }
      setTemplateSaved('Шаблон удалён.');
      await reloadTemplates();
    } catch (err) {
      setTemplateError(errorText(err));
    }
  };

  const startEditTemplate = (template: SupportTemplate) => {
    setEditingTemplateId(template.id);
    setTemplateForm({ title: template.title, text: template.text });
    setTemplateError(null);
    setTemplateSaved(null);
  };

  const cancelEditTemplate = () => {
    setEditingTemplateId(null);
    setTemplateForm(EMPTY_TEMPLATE);
    setTemplateError(null);
  };

  const applyTemplate = (templateId: string) => {
    const template = templates.find((item) => item.id === Number(templateId));
    if (template) setDraft(template.text);
  };

  if (!canUse) {
    return (
      <div className={styles.page}>
        <header className={styles.header}>
          <div>
            <h1>Поддержка жильцов</h1>
            <p>Очередь обращений, переписка с жильцами, шаблоны ответов и статистика.</p>
          </div>
        </header>

        <div className={styles.locked}>
          <Lock size={20} />
          <span>
            Раздел доступен ролям support и admin. Для роли staff API возвращает 403 на
            очередь обращений.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Поддержка жильцов</h1>
          <p>Очередь обращений, переписка с жильцами, шаблоны ответов и статистика.</p>
        </div>
        <div className={styles.headerActions}>
          <span className={socketOnline ? styles.badgeOk : styles.badgeOff}>
            live: {socketOnline ? 'онлайн' : 'офлайн'}
          </span>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              setTicketsLoading(true);
              void loadTickets();
              void refreshStats();
            }}
          >
            <RefreshCw size={16} />
            Обновить
          </button>
        </div>
      </header>

      <section className={styles.statsGrid}>
        <div className={styles.statCard}>
          <span>Всего обращений</span>
          <strong>{stats?.total ?? '—'}</strong>
        </div>
        <div className={styles.statCard}>
          <span>Новые</span>
          <strong>{stats?.open ?? '—'}</strong>
        </div>
        <div className={styles.statCard}>
          <span>В работе</span>
          <strong>{stats?.in_progress ?? '—'}</strong>
        </div>
        <div className={styles.statCard}>
          <span>Решённые</span>
          <strong>{stats?.resolved ?? '—'}</strong>
        </div>
        <div className={styles.statCard}>
          <span>Первый ответ</span>
          <strong>{formatDuration(stats?.avg_first_response_s ?? null)}</strong>
        </div>
        <div className={styles.statCard}>
          <span>Среднее решение</span>
          <strong>{formatDuration(stats?.avg_resolution_s ?? null)}</strong>
        </div>
        <div className={styles.statCard}>
          <span>Средняя оценка</span>
          <strong>{stats?.avg_rating ? `${stats.avg_rating} / 5` : '—'}</strong>
        </div>
      </section>

      <div className={styles.tabs}>
        <button
          type="button"
          className={tab === 'queue' ? styles.tabActive : styles.tab}
          onClick={() => setTab('queue')}
        >
          <Inbox size={16} />
          Очередь
        </button>
        <button
          type="button"
          className={tab === 'templates' ? styles.tabActive : styles.tab}
          onClick={() => setTab('templates')}
        >
          <FileText size={16} />
          Шаблоны
        </button>
      </div>

      {tab === 'queue' && (
        <>
          <div className={styles.filters}>
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? styles.filterActive : styles.filter}
                onClick={() => {
                  if (item.id === filter) return;
                  setTicketsLoading(true);
                  setFilter(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {ticketsError && <div className={styles.error}>{ticketsError}</div>}

          <div className={styles.queueGrid}>
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>
                    <Inbox size={18} />
                  </span>
                  <h2>Обращения</h2>
                </div>
                <span className={styles.muted}>{tickets.length}</span>
              </div>

              {ticketsLoading ? (
                <p className={styles.muted}>Загрузка обращений...</p>
              ) : tickets.length === 0 ? (
                <p className={styles.muted}>Обращений нет.</p>
              ) : (
                <div className={styles.ticketList}>
                  {tickets.map((ticket) => (
                    <button
                      key={ticket.id}
                      type="button"
                      className={
                        ticket.id === selectedId ? styles.ticketActive : styles.ticket
                      }
                      onClick={() => handleSelectTicket(ticket.id)}
                    >
                      <span className={styles.ticketTop}>
                        <strong>{ticket.subject || `Обращение #${ticket.id}`}</strong>
                        <span className={statusClass(ticket.ticket_status)}>
                          {statusLabel(ticket.ticket_status)}
                        </span>
                      </span>
                      <span className={styles.ticketMeta}>
                        {apartmentLabel(ticket.apartment_id)} · {ticketResident(ticket)}
                      </span>
                      <span className={styles.ticketMeta}>
                        {ticket.last_message?.text
                          ? truncate(ticket.last_message.text)
                          : 'Нет сообщений'}{' '}
                        · {formatDate(ticket.updated_at)}
                      </span>
                      <span className={styles.ticketMetaRow}>
                        <span>Оператор: {memberName(ticket, ticket.assignee_id)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className={styles.card}>
              {!selected ? (
                <p className={styles.muted}>Выберите обращение из списка.</p>
              ) : (
                <>
                  <div className={styles.detailHeader}>
                    <div>
                      <div className={styles.detailTitle}>
                        <h2>{selected.subject || `Обращение #${selected.id}`}</h2>
                        <span className={statusClass(selected.ticket_status)}>
                          {statusLabel(selected.ticket_status)}
                        </span>
                      </div>
                      <p className={styles.muted}>
                        Создано {formatDate(selected.created_at)} · Обновлено{' '}
                        {formatDate(selected.updated_at)}
                      </p>
                    </div>

                    <div className={styles.detailActions}>
                      {isSupport &&
                        selected.ticket_status !== 'resolved' &&
                        selected.assignee_id !== user?.id && (
                          <button
                            type="button"
                            className={styles.primaryButton}
                            onClick={handleTake}
                            disabled={acting}
                          >
                            <UserCheck size={16} />
                            Взять себе
                          </button>
                        )}

                      {selected.ticket_status !== 'resolved' && (
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={handleResolve}
                          disabled={acting}
                        >
                          <CheckCircle2 size={16} />
                          Решено
                        </button>
                      )}

                      {selected.ticket_status !== 'resolved' &&
                        operatorOptions.length > 0 && (
                          <div className={styles.assignBox}>
                            <select
                              className={styles.select}
                              value={assigneeId}
                              onChange={(event) => setAssigneeId(event.target.value)}
                            >
                              <option value="">Передать...</option>
                              {operatorOptions.map((operator) => (
                                <option key={operator.id} value={operator.id}>
                                  {operator.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              onClick={handleAssign}
                              disabled={acting || !assigneeId}
                            >
                              Передать
                            </button>
                          </div>
                        )}

                      {isSupport && (
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setToRequestOpen((value) => !value)}
                        >
                          <Wrench size={16} />
                          В заявку
                        </button>
                      )}

                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => {
                          setIncidentOpen((value) => !value);
                          if (!incidentTitle) {
                            setIncidentTitle(
                              selected.subject || `Обращение #${selected.id}`,
                            );
                          }
                        }}
                      >
                        <AlertTriangle size={16} />
                        Инцидент
                      </button>
                    </div>
                  </div>

                  <div className={styles.metaGrid}>
                    <div>
                      <span className={styles.metaLabel}>Оператор</span>
                      <strong>{memberName(selected, selected.assignee_id)}</strong>
                    </div>
                    <div>
                      <span className={styles.metaLabel}>Квартира</span>
                      <strong>{apartmentLabel(selected.apartment_id)}</strong>
                    </div>
                    <div>
                      <span className={styles.metaLabel}>Первый ответ</span>
                      <strong>{formatDate(selected.first_response_at)}</strong>
                    </div>
                    <div>
                      <span className={styles.metaLabel}>Решено</span>
                      <strong>{formatDate(selected.resolved_at)}</strong>
                    </div>
                    <div>
                      <span className={styles.metaLabel}>Оценка</span>
                      <strong>
                        {selected.rating ? `${selected.rating.stars} / 5` : '—'}
                      </strong>
                    </div>
                  </div>

                  <div className={styles.residentCard}>
                    <div className={styles.residentHeader}>
                      <Users size={16} />
                      <strong>Карточка жильца</strong>
                    </div>
                    {apartmentDetail &&
                    apartmentDetail.id === selectedApartmentId &&
                    apartmentDetail.residents.length > 0 ? (
                      <ul className={styles.residentList}>
                        {apartmentDetail.residents.map((resident) => {
                          const info = residentById.get(resident.user_id);
                          return (
                            <li key={resident.user_id}>
                              <strong>{resident.name}</strong>
                              <span className={styles.muted}>
                                {info?.phone || 'телефон не указан'} ·{' '}
                                {resident.role === 'owner' ? 'владелец' : 'член семьи'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className={styles.muted}>
                        {selected.apartment_id
                          ? 'Нет данных о жильцах.'
                          : 'Обращение без квартиры.'}
                      </p>
                    )}
                  </div>

                  {actionError && <div className={styles.error}>{actionError}</div>}
                  {actionSaved && <div className={styles.success}>{actionSaved}</div>}

                  {toRequestOpen && isSupport && (
                    <form className={styles.inlineForm} onSubmit={handleToRequest}>
                      <h3>Заявка из обращения</h3>
                      <label className={styles.field}>
                        <span>Категория</span>
                        <select
                          className={styles.select}
                          value={toRequestCategory}
                          onChange={(event) => setToRequestCategory(event.target.value)}
                        >
                          <option value="">Другое</option>
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span>Описание</span>
                        <textarea
                          className={styles.textarea}
                          rows={2}
                          value={toRequestDescription}
                          onChange={(event) =>
                            setToRequestDescription(event.target.value)
                          }
                          placeholder={selected.subject || 'Описание заявки'}
                        />
                      </label>
                      <div className={styles.inlineActions}>
                        <button
                          type="submit"
                          className={styles.primaryButton}
                          disabled={acting}
                        >
                          Создать заявку
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setToRequestOpen(false)}
                        >
                          Отмена
                        </button>
                      </div>
                    </form>
                  )}

                  {incidentOpen && (
                    <form className={styles.inlineForm} onSubmit={handleCreateIncident}>
                      <h3>Инцидент из обращения</h3>
                      <label className={styles.field}>
                        <span>Заголовок</span>
                        <input
                          className={styles.input}
                          value={incidentTitle}
                          onChange={(event) => setIncidentTitle(event.target.value)}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Описание</span>
                        <textarea
                          className={styles.textarea}
                          rows={2}
                          value={incidentDescription}
                          onChange={(event) =>
                            setIncidentDescription(event.target.value)
                          }
                          placeholder="Что произошло"
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Уровень</span>
                        <select
                          className={styles.select}
                          value={incidentLevel}
                          onChange={(event) => setIncidentLevel(event.target.value)}
                        >
                          <option value="info">Информация</option>
                          <option value="warning">Предупреждение</option>
                          <option value="critical">Критический</option>
                        </select>
                      </label>
                      <div className={styles.inlineActions}>
                        <button
                          type="submit"
                          className={styles.primaryButton}
                          disabled={acting}
                        >
                          Создать инцидент
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setIncidentOpen(false)}
                        >
                          Отмена
                        </button>
                      </div>
                    </form>
                  )}

                  <div className={styles.messages}>
                    {messagesLoading ? (
                      <p className={styles.muted}>Загрузка сообщений...</p>
                    ) : messagesError ? (
                      <div className={styles.error}>{messagesError}</div>
                    ) : messages.length === 0 ? (
                      <p className={styles.muted}>Сообщений пока нет.</p>
                    ) : (
                      messages.map((message) => (
                        <div
                          key={message.id}
                          className={
                            message.system
                              ? styles.messageSystem
                              : message.deleted
                                ? styles.messageDeleted
                                : styles.message
                          }
                        >
                          <div className={styles.messageTop}>
                            <strong>
                              {message.author_id === null
                                ? 'Система'
                                : memberName(selected, message.author_id)}
                            </strong>
                            <span className={styles.messageDate}>
                              {formatDate(message.created_at)}
                            </span>
                          </div>
                          <p>
                            {message.deleted ? 'Сообщение удалено' : message.text}
                          </p>
                        </div>
                      ))
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  <form className={styles.replyForm} onSubmit={handleSend}>
                    <textarea
                      className={styles.textarea}
                      rows={3}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder="Ответ жильцу..."
                    />
                    <div className={styles.replyRow}>
                      <select
                        className={styles.select}
                        value=""
                        onChange={(event) => applyTemplate(event.target.value)}
                      >
                        <option value="">Шаблон ответа...</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={sending || !draft.trim()}
                      >
                        <Send size={16} />
                        {sending ? 'Отправка...' : 'Отправить'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </section>
          </div>
        </>
      )}

      {tab === 'templates' && (
        <div className={styles.templatesGrid}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <Plus size={18} />
                </span>
                <h2>{editingTemplateId === null ? 'Новый шаблон' : 'Изменить шаблон'}</h2>
              </div>
            </div>

            {templateError && <div className={styles.error}>{templateError}</div>}
            {templateSaved && <div className={styles.success}>{templateSaved}</div>}

            <form className={styles.form} onSubmit={handleTemplateSubmit}>
              <label className={styles.field}>
                <span>Заголовок</span>
                <input
                  className={styles.input}
                  value={templateForm.title}
                  onChange={(event) =>
                    setTemplateForm({ ...templateForm, title: event.target.value })
                  }
                  placeholder="Например, «Принято в работу»"
                />
              </label>
              <label className={styles.field}>
                <span>Текст</span>
                <textarea
                  className={styles.textarea}
                  rows={5}
                  value={templateForm.text}
                  onChange={(event) =>
                    setTemplateForm({ ...templateForm, text: event.target.value })
                  }
                  placeholder="Текст быстрого ответа"
                />
              </label>
              <div className={styles.inlineActions}>
                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={!templateForm.title.trim() || !templateForm.text.trim()}
                >
                  {editingTemplateId === null ? 'Создать' : 'Сохранить'}
                </button>
                {editingTemplateId !== null && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={cancelEditTemplate}
                  >
                    Отмена
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitle}>
                <span className={styles.cardIcon}>
                  <FileText size={18} />
                </span>
                <h2>Шаблоны ответов</h2>
              </div>
              <span className={styles.muted}>{templates.length}</span>
            </div>

            {templates.length === 0 ? (
              <p className={styles.muted}>Шаблонов пока нет.</p>
            ) : (
              <div className={styles.templateList}>
                {templates.map((template) => (
                  <article key={template.id} className={styles.templateItem}>
                    <div className={styles.templateTop}>
                      <strong>{template.title}</strong>
                      <div className={styles.templateActions}>
                        <button
                          type="button"
                          className={styles.iconButton}
                          onClick={() => startEditTemplate(template)}
                          aria-label="Изменить шаблон"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconButtonDanger}
                          onClick={() => void handleDeleteTemplate(template.id)}
                          aria-label="Удалить шаблон"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <p>{template.text}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default SupportPage;
