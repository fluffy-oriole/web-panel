import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import styles from './IncidentsPage.module.css';
import {
  addIncidentComment,
  createIncident,
  getBuildings,
  getChatMessages,
  getIncident,
  getIncidents,
  getRequest,
  getRequestCategories,
  getRequests,
  getSocketUrl,
  getUsers,
  notifyIncident,
  patchIncident,
  patchRequest,
  sendChatMessage,
  type Building,
  type ChatMessage,
  type Incident,
  type IncidentDetail,
  type IncidentPatch,
  type RequestCategory,
  type RequestDetail,
  type RequestItem,
  type RequestPatch,
  type User,
} from '../api/incidents';

const INCIDENT_STATUSES = ['new', 'in_progress', 'resolved'];
const REQUEST_STATUSES = ['new', 'assigned', 'in_progress', 'done', 'closed', 'cancelled'];
const INCIDENT_LEVELS = ['critical', 'warning', 'info'];

const INCIDENT_STATUS_LABELS: Record<string, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  resolved: 'Решена',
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

type Tab = 'incidents' | 'requests' | 'staff';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

type Person = {
  id: number;
  name: string;
  phone: string | null;
};

type SocketMessage = {
  type: string;
  data?: Record<string, unknown>;
};

function getCurrentUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionUser>;
    if (typeof parsed.id !== 'number' || typeof parsed.role !== 'string') return null;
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

function toPerson(user: User): Person {
  return { id: user.id, name: user.name, phone: user.phone };
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Не удалось выполнить действие.';
}

function incidentStatusLabel(status: string) {
  return INCIDENT_STATUS_LABELS[status] ?? status;
}

function requestStatusLabel(status: string) {
  return REQUEST_STATUS_LABELS[status] ?? status;
}

function incidentLevelLabel(level: string) {
  return LEVEL_LABELS[level] ?? level;
}

function incidentStatusClass(status: string) {
  if (status === 'resolved') return styles.badgeOk;
  if (status === 'in_progress') return styles.badgeInfo;
  return styles.badgeWarn;
}

function requestStatusClass(status: string) {
  if (status === 'done' || status === 'closed') return styles.badgeOk;
  if (status === 'in_progress') return styles.badgeInfo;
  if (status === 'cancelled') return styles.badgeOff;
  return styles.badgeWarn;
}

function levelClass(level: string) {
  if (level === 'critical') return styles.badgeDanger;
  if (level === 'warning') return styles.badgeWarn;
  return styles.badgeInfo;
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU');
}

function toDateTimeInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.modalOverlay} onClick={onClose} role="presentation">
      <div
        className={styles.modal}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className={styles.modalHeader}>
          <h2>{title}</h2>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <div className={styles.modalBody}>{children}</div>
      </div>
    </div>
  );
}

function IncidentsPage() {
  const [me] = useState<SessionUser | null>(getCurrentUser);
  const role = me?.role ?? '';
  const isAdmin = role === 'admin';
  const isSupport = role === 'support';
  const isStaff = role === 'staff';
  const canManageIncident = isAdmin || isStaff;
  const canCreateIncident = isAdmin || isSupport;
  const canNotifyIncident = isAdmin || isSupport;
  const canCommentIncident = isAdmin || isStaff;

  const [tab, setTab] = useState<Tab>('incidents');
  const [compact, setCompact] = useState(isStaff);

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [categories, setCategories] = useState<RequestCategory[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [knownUsers, setKnownUsers] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [socketOnline, setSocketOnline] = useState(false);

  const [incidentStatusFilter, setIncidentStatusFilter] = useState('all');
  const [incidentLevelFilter, setIncidentLevelFilter] = useState('all');
  const [requestCategoryFilter, setRequestCategoryFilter] = useState('all');

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    description: '',
    building_id: '',
    level: 'warning',
  });
  const [creating, setCreating] = useState(false);

  const [selectedIncidentId, setSelectedIncidentId] = useState<number | null>(null);
  const [incidentDetail, setIncidentDetail] = useState<IncidentDetail | null>(null);
  const [incidentLoading, setIncidentLoading] = useState(false);
  const [incidentModalError, setIncidentModalError] = useState<string | null>(null);
  const [incidentNotice, setIncidentNotice] = useState<string | null>(null);
  const [incidentForm, setIncidentForm] = useState({
    status: 'new',
    assignee_id: '',
    deadline: '',
  });
  const [incidentSaving, setIncidentSaving] = useState(false);
  const [incidentComment, setIncidentComment] = useState('');
  const [incidentNotifyText, setIncidentNotifyText] = useState('');

  const [selectedRequestId, setSelectedRequestId] = useState<number | null>(null);
  const [requestDetail, setRequestDetail] = useState<RequestDetail | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestModalError, setRequestModalError] = useState<string | null>(null);
  const [requestForm, setRequestForm] = useState({
    status: 'new',
    assignee_id: '',
    deadline: '',
  });
  const [requestSaving, setRequestSaving] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [chatSending, setChatSending] = useState(false);

  const peopleById = useMemo(() => {
    const map = new Map<number, string>();
    people.forEach((person) => map.set(person.id, person.name));
    return map;
  }, [people]);

  const userNames = useMemo(() => {
    const map = new Map<number, string>();
    knownUsers.forEach((user) => map.set(user.id, user.name));
    people.forEach((person) => {
      if (!map.has(person.id)) map.set(person.id, person.name);
    });
    if (me) map.set(me.id, me.name || me.login);
    return map;
  }, [knownUsers, people, me]);

  const filteredIncidents = useMemo(
    () =>
      incidents.filter((incident) => {
        const byStatus =
          incidentStatusFilter === 'all' || incident.status === incidentStatusFilter;
        const byLevel = incidentLevelFilter === 'all' || incident.level === incidentLevelFilter;
        return byStatus && byLevel;
      }),
    [incidents, incidentStatusFilter, incidentLevelFilter],
  );

  const filteredRequests = useMemo(
    () =>
      requests.filter(
        (request) =>
          requestCategoryFilter === 'all' ||
          String(request.category_id) === requestCategoryFilter,
      ),
    [requests, requestCategoryFilter],
  );

  const myIncidents = useMemo(
    () => incidents.filter((incident) => incident.status !== 'resolved'),
    [incidents],
  );

  const myRequests = useMemo(
    () =>
      requests.filter(
        (request) => !['done', 'closed', 'cancelled'].includes(request.status),
      ),
    [requests],
  );

  const requestStatusOptions = useMemo(() => {
    if (isStaff && requestDetail) {
      return Array.from(new Set([requestDetail.status, 'in_progress', 'done']));
    }
    return REQUEST_STATUSES;
  }, [isStaff, requestDetail]);

  const buildingLabel = (id: number | null) => {
    if (!id) return 'Все дома';
    return buildings.find((building) => building.id === id)?.name ?? `Дом #${id}`;
  };

  const assigneeLabel = (id: number | null) => {
    if (!id) return 'Не назначен';
    return peopleById.get(id) ?? `Исполнитель #${id}`;
  };

  const commentAuthor = (id: number) => userNames.get(id) ?? `Сотрудник #${id}`;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setActionError(null);

    const usersPromise: Promise<{ items: User[]; next_cursor: string | null }> =
      role === 'staff' ? Promise.resolve({ items: [], next_cursor: null }) : getUsers();

    const [incResult, reqResult, catResult, bldResult, usersResult] = await Promise.allSettled([
      getIncidents(),
      getRequests(),
      getRequestCategories(),
      getBuildings(),
      usersPromise,
    ]);

    const problems: string[] = [];
    let incidentList: Incident[] = [];
    let requestList: RequestItem[] = [];

    if (incResult.status === 'fulfilled') {
      incidentList = incResult.value.items;
      setIncidents(incidentList);
    } else {
      problems.push(errorText(incResult.reason));
    }

    if (reqResult.status === 'fulfilled') {
      requestList = reqResult.value.items;
      setRequests(requestList);
    } else {
      problems.push(errorText(reqResult.reason));
    }

    if (catResult.status === 'fulfilled') setCategories(catResult.value.items);
    if (bldResult.status === 'fulfilled') setBuildings(bldResult.value.items);

    const apiUsers = usersResult.status === 'fulfilled' ? usersResult.value.items : [];
    setKnownUsers(apiUsers.map((user) => ({ id: user.id, name: user.name })));

    if (role === 'staff') {
      setPeople(
        me ? [{ id: me.id, name: me.name || me.login, phone: null }] : [],
      );
    } else {
      const fromApi = apiUsers
        .filter((user) => user.role === 'staff')
        .map(toPerson);
      const assigneeIds = new Set<number>();
      incidentList.forEach((incident) => {
        if (incident.assignee_id) assigneeIds.add(incident.assignee_id);
      });
      requestList.forEach((request) => {
        if (request.assignee_id) assigneeIds.add(request.assignee_id);
      });
      const fallback = [...assigneeIds]
        .filter((id) => !fromApi.some((person) => person.id === id))
        .map((id) => ({ id, name: `Исполнитель #${id}`, phone: null }));
      let list = [...fromApi, ...fallback];
      if (list.length === 0 && me) {
        list = [{ id: me.id, name: me.name || me.login, phone: null }];
      }
      setPeople(list);
    }

    if (problems.length > 0) setError(problems[0]);
    setUpdatedAt(new Date());
    setLoading(false);
  }, [role, me]);

  const reloadIncidents = useCallback(async () => {
    try {
      const data = await getIncidents();
      setIncidents(data.items);
      setUpdatedAt(new Date());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  const reloadRequests = useCallback(async () => {
    try {
      const data = await getRequests();
      setRequests(data.items);
      setUpdatedAt(new Date());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  const refreshChat = useCallback(
    async (chatId: number) => {
      if (role === 'support') {
        setChatMessages([]);
        setChatError('Оператор поддержки не имеет доступа к чату заявки (ограничение API).');
        return;
      }
      try {
        const data = await getChatMessages(chatId);
        setChatMessages(data.items);
        setChatError(null);
      } catch (err) {
        setChatMessages([]);
        setChatError(errorText(err));
      }
    },
    [role],
  );

  const refreshIncidentDetail = useCallback(async (id: number) => {
    try {
      const detail = await getIncident(id);
      setIncidentDetail(detail);
      setIncidentForm({
        status: detail.status,
        assignee_id: detail.assignee_id ? String(detail.assignee_id) : '',
        deadline: toDateTimeInput(detail.deadline),
      });
    } catch {
      // Если деталь не загрузилась, оставляем уже открытые данные.
    }
  }, []);

  const refreshRequestDetail = useCallback(
    async (id: number, resetForm: boolean) => {
      try {
        const detail = await getRequest(id);
        setRequestDetail(detail);
        setRequestForm({
          status: detail.status,
          assignee_id: detail.assignee_id ? String(detail.assignee_id) : '',
          deadline: toDateTimeInput(detail.deadline),
        });
        if (detail.chat_id) void refreshChat(detail.chat_id);
      } catch (err) {
        if (resetForm) setRequestModalError(errorText(err));
      }
    },
    [refreshChat],
  );

  const openIncident = useCallback(async (id: number) => {
    setSelectedIncidentId(id);
    setIncidentDetail(null);
    setIncidentLoading(true);
    setIncidentModalError(null);
    setIncidentNotice(null);
    setIncidentComment('');
    setIncidentNotifyText('');
    try {
      const detail = await getIncident(id);
      setIncidentDetail(detail);
      setIncidentForm({
        status: detail.status,
        assignee_id: detail.assignee_id ? String(detail.assignee_id) : '',
        deadline: toDateTimeInput(detail.deadline),
      });
    } catch (err) {
      setIncidentModalError(errorText(err));
    } finally {
      setIncidentLoading(false);
    }
  }, []);

  const openRequest = useCallback(
    async (id: number) => {
      setSelectedRequestId(id);
      setRequestDetail(null);
      setRequestLoading(true);
      setRequestModalError(null);
      setChatMessages([]);
      setActiveChatId(null);
      setChatError(null);
      setChatText('');
      try {
        const detail = await getRequest(id);
        setRequestDetail(detail);
        setRequestForm({
          status: detail.status,
          assignee_id: detail.assignee_id ? String(detail.assignee_id) : '',
          deadline: toDateTimeInput(detail.deadline),
        });
        setActiveChatId(detail.chat_id);
        if (detail.chat_id) void refreshChat(detail.chat_id);
      } catch (err) {
        setRequestModalError(errorText(err));
      } finally {
        setRequestLoading(false);
      }
    },
    [refreshChat],
  );

  const handleSocketMessage = useCallback(
    (message: SocketMessage) => {
      const data = message.data ?? {};

      if (message.type === 'incident.created' || message.type === 'incident.updated') {
        void reloadIncidents();
        const id = Number(data.id);
        if (selectedIncidentId && id === selectedIncidentId) {
          void refreshIncidentDetail(selectedIncidentId);
        }
        return;
      }

      if (message.type === 'request.updated') {
        void reloadRequests();
        const id = Number(data.id);
        if (selectedRequestId && id === selectedRequestId) {
          void refreshRequestDetail(selectedRequestId, false);
        }
        return;
      }

      if (message.type === 'chat.message') {
        const chatId = Number(data.chat_id);
        if (activeChatId && chatId === activeChatId) {
          void refreshChat(chatId);
        }
      }
    },
    [
      reloadIncidents,
      reloadRequests,
      selectedIncidentId,
      selectedRequestId,
      refreshIncidentDetail,
      refreshRequestDetail,
      activeChatId,
      refreshChat,
    ],
  );

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    const timer = window.setInterval(() => {
      void loadAll();
    }, 30000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [loadAll]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(getSocketUrl());

      socket.onopen = () => {
        setSocketOnline(true);
        socket?.send(
          JSON.stringify({
            type: 'subscribe',
            channels: ['incidents', 'requests', 'chats'],
          }),
        );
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
        if (!closed) reconnectTimer = window.setTimeout(connect, 5000);
      };
    };

    connect();

    return () => {
      closed = true;
      window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [handleSocketMessage]);

  const handleCreateIncident = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!createForm.title.trim()) return;

    setCreating(true);
    setActionError(null);
    try {
      const created = await createIncident({
        title: createForm.title.trim(),
        description: createForm.description.trim() || undefined,
        building_id: createForm.building_id ? Number(createForm.building_id) : undefined,
        level: createForm.level,
      });
      setIncidents((prev) => [created, ...prev]);
      setCreateForm({ title: '', description: '', building_id: '', level: 'warning' });
      setShowCreate(false);
      setUpdatedAt(new Date());
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setCreating(false);
    }
  };

  const handlePatchIncident = async () => {
    if (!incidentDetail) return;

    const body: IncidentPatch = {};
    if (isAdmin) {
      if (incidentForm.status !== incidentDetail.status) body.status = incidentForm.status;
      if (incidentForm.assignee_id) {
        const nextAssignee = Number(incidentForm.assignee_id);
        if (nextAssignee !== incidentDetail.assignee_id) body.assignee_id = nextAssignee;
      }
      if (incidentForm.deadline) {
        const nextDeadline = new Date(incidentForm.deadline).getTime();
        const currentDeadline = incidentDetail.deadline
          ? new Date(incidentDetail.deadline).getTime()
          : 0;
        if (nextDeadline !== currentDeadline) {
          body.deadline = new Date(incidentForm.deadline).toISOString();
        }
      }
    } else if (isStaff) {
      if (incidentForm.status !== incidentDetail.status) body.status = incidentForm.status;
    }

    if (Object.keys(body).length === 0) {
      setIncidentModalError('Изменений нет.');
      return;
    }

    setIncidentSaving(true);
    setIncidentModalError(null);
    setIncidentNotice(null);
    try {
      const updated = await patchIncident(incidentDetail.id, body);
      setIncidentDetail((prev) => (prev ? { ...prev, ...updated } : prev));
      setIncidents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setIncidentForm({
        status: updated.status,
        assignee_id: updated.assignee_id ? String(updated.assignee_id) : '',
        deadline: toDateTimeInput(updated.deadline),
      });
      setUpdatedAt(new Date());
    } catch (err) {
      setIncidentModalError(errorText(err));
    } finally {
      setIncidentSaving(false);
    }
  };

  const handleAddComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = incidentComment.trim();
    if (!incidentDetail || !text) return;

    setIncidentSaving(true);
    setIncidentModalError(null);
    try {
      const updated = await addIncidentComment(incidentDetail.id, text);
      setIncidentDetail(updated);
      setIncidentComment('');
    } catch (err) {
      setIncidentModalError(errorText(err));
    } finally {
      setIncidentSaving(false);
    }
  };

  const handleNotify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = incidentNotifyText.trim();
    if (!incidentDetail || !text) return;

    setIncidentSaving(true);
    setIncidentModalError(null);
    setIncidentNotice(null);
    try {
      const result = await notifyIncident(incidentDetail.id, text);
      setIncidentNotifyText('');
      setIncidentNotice(`Уведомление отправлено жильцам: ${result.sent}.`);
    } catch (err) {
      setIncidentModalError(errorText(err));
    } finally {
      setIncidentSaving(false);
    }
  };

  const handlePatchRequest = async () => {
    if (!requestDetail) return;

    const body: RequestPatch = {};
    if (isStaff) {
      if (requestForm.status !== requestDetail.status) body.status = requestForm.status;
    } else {
      if (requestForm.status !== requestDetail.status) body.status = requestForm.status;
      if (requestForm.assignee_id) {
        const nextAssignee = Number(requestForm.assignee_id);
        if (nextAssignee !== requestDetail.assignee_id) body.assignee_id = nextAssignee;
      }
      if (requestForm.deadline) {
        const nextDeadline = new Date(requestForm.deadline).getTime();
        const currentDeadline = requestDetail.deadline
          ? new Date(requestDetail.deadline).getTime()
          : 0;
        if (nextDeadline !== currentDeadline) {
          body.deadline = new Date(requestForm.deadline).toISOString();
        }
      }
    }

    if (Object.keys(body).length === 0) {
      setRequestModalError('Изменений нет.');
      return;
    }

    setRequestSaving(true);
    setRequestModalError(null);
    try {
      const updated = await patchRequest(requestDetail.id, body);
      setRequestDetail(updated);
      setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setRequestForm({
        status: updated.status,
        assignee_id: updated.assignee_id ? String(updated.assignee_id) : '',
        deadline: toDateTimeInput(updated.deadline),
      });
      if (updated.chat_id) void refreshChat(updated.chat_id);
      setUpdatedAt(new Date());
    } catch (err) {
      setRequestModalError(errorText(err));
    } finally {
      setRequestSaving(false);
    }
  };

  const handleSendChat = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const chatId = requestDetail?.chat_id;
    const text = chatText.trim();
    if (!chatId || !text) return;

    setChatSending(true);
    setChatError(null);
    try {
      const message = await sendChatMessage(chatId, text);
      setChatMessages((prev) => [...prev, message]);
      setChatText('');
    } catch (err) {
      setChatError(errorText(err));
    } finally {
      setChatSending(false);
    }
  };

  const quickIncidentStatus = async (id: number, status: string) => {
    setActionError(null);
    try {
      const updated = await patchIncident(id, { status });
      setIncidents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setIncidentDetail((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
      setUpdatedAt(new Date());
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const quickRequestStatus = async (id: number, status: string) => {
    setActionError(null);
    try {
      const updated = await patchRequest(id, { status });
      setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setRequestDetail((prev) => (prev && prev.id === updated.id ? updated : prev));
      setUpdatedAt(new Date());
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const closeIncident = () => {
    setSelectedIncidentId(null);
    setIncidentDetail(null);
    setIncidentModalError(null);
    setIncidentNotice(null);
  };

  const closeRequest = () => {
    setSelectedRequestId(null);
    setRequestDetail(null);
    setRequestModalError(null);
    setChatMessages([]);
    setActiveChatId(null);
    setChatError(null);
  };

  return (
    <div className={compact ? `${styles.page} ${styles.compact}` : styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Работа с проблемами</h1>
          <p>Инциденты, заявки жильцов и загрузка исполнителей</p>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.muted}>
            Обновлено: {updatedAt ? updatedAt.toLocaleTimeString('ru-RU') : '—'}
          </span>
          <span className={socketOnline ? styles.badgeOk : styles.badgeOff}>
            live: {socketOnline ? 'онлайн' : 'офлайн'}
          </span>
          <button
            type="button"
            className={styles.ghostButton}
            onClick={() => setCompact((value) => !value)}
          >
            <Smartphone size={16} />
            {compact ? 'Обычный режим' : 'Мобильный режим'}
          </button>
          <button type="button" className={styles.refreshButton} onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={16} />
            Обновить
          </button>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}
      {actionError && <div className={styles.error}>{actionError}</div>}

      <div className={styles.tabs}>
        <button
          type="button"
          className={tab === 'incidents' ? styles.tabActive : styles.tab}
          onClick={() => setTab('incidents')}
        >
          <AlertTriangle size={16} />
          Инциденты
          <span className={styles.tabCount}>{incidents.length}</span>
        </button>
        <button
          type="button"
          className={tab === 'requests' ? styles.tabActive : styles.tab}
          onClick={() => setTab('requests')}
        >
          <Wrench size={16} />
          Заявки жильцов
          <span className={styles.tabCount}>{requests.length}</span>
        </button>
        <button
          type="button"
          className={tab === 'staff' ? styles.tabActive : styles.tab}
          onClick={() => setTab('staff')}
        >
          <Users size={16} />
          Исполнители
          <span className={styles.tabCount}>{people.length}</span>
        </button>
      </div>

      {tab === 'incidents' && (
        <section className={styles.section}>
          <div className={styles.toolbar}>
            <div className={styles.filters}>
              <label className={styles.fieldInline}>
                <span>Статус</span>
                <select
                  className={styles.select}
                  value={incidentStatusFilter}
                  onChange={(event) => setIncidentStatusFilter(event.target.value)}
                >
                  <option value="all">Все</option>
                  {INCIDENT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {incidentStatusLabel(status)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldInline}>
                <span>Уровень</span>
                <select
                  className={styles.select}
                  value={incidentLevelFilter}
                  onChange={(event) => setIncidentLevelFilter(event.target.value)}
                >
                  <option value="all">Все</option>
                  {INCIDENT_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {incidentLevelLabel(level)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {canCreateIncident && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setShowCreate((value) => !value)}
              >
                <Plus size={16} />
                {showCreate ? 'Скрыть форму' : 'Новый инцидент'}
              </button>
            )}
          </div>

          {showCreate && canCreateIncident && (
            <form className={styles.createForm} onSubmit={handleCreateIncident}>
              <h2>Новый инцидент</h2>
              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Название</span>
                  <input
                    className={styles.input}
                    value={createForm.title}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, title: event.target.value })
                    }
                    placeholder="Например: протечка в подвале"
                    required
                  />
                </label>
                <label className={styles.field}>
                  <span>Дом</span>
                  <select
                    className={styles.select}
                    value={createForm.building_id}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, building_id: event.target.value })
                    }
                  >
                    <option value="">Все дома</option>
                    {buildings.map((building) => (
                      <option key={building.id} value={String(building.id)}>
                        {building.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>Уровень</span>
                  <select
                    className={styles.select}
                    value={createForm.level}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, level: event.target.value })
                    }
                  >
                    {INCIDENT_LEVELS.map((level) => (
                      <option key={level} value={level}>
                        {incidentLevelLabel(level)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span>Описание</span>
                  <textarea
                    className={styles.textarea}
                    rows={3}
                    value={createForm.description}
                    onChange={(event) =>
                      setCreateForm({ ...createForm, description: event.target.value })
                    }
                    placeholder="Что случилось и где"
                  />
                </label>
              </div>
              <button type="submit" className={styles.primaryButton} disabled={creating}>
                {creating ? 'Создание...' : 'Создать инцидент'}
              </button>
            </form>
          )}

          {filteredIncidents.length === 0 ? (
            <p className={styles.empty}>Инцидентов нет.</p>
          ) : (
            <div className={styles.incidentGrid}>
              {filteredIncidents.map((incident) => (
                <button
                  type="button"
                  key={incident.id}
                  className={styles.incidentCard}
                  onClick={() => void openIncident(incident.id)}
                >
                  <div className={styles.cardTop}>
                    <span className={levelClass(incident.level)}>
                      {incidentLevelLabel(incident.level)}
                    </span>
                    <span className={incidentStatusClass(incident.status)}>
                      {incidentStatusLabel(incident.status)}
                    </span>
                  </div>
                  <strong className={styles.cardTitle}>{incident.title}</strong>
                  <p className={styles.cardText}>{incident.description || 'Без описания'}</p>
                  <div className={styles.cardMeta}>
                    <span>{buildingLabel(incident.building_id)}</span>
                    <span>{assigneeLabel(incident.assignee_id)}</span>
                    <span>{formatDate(incident.created_at)}</span>
                  </div>
                  {incident.alarm_id !== null && (
                    <span className={styles.sourceBadge}>
                      <AlertTriangle size={13} />
                      от датчика, авария #{incident.alarm_id}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'requests' && (
        <section className={styles.section}>
          <div className={styles.toolbar}>
            <label className={styles.fieldInline}>
              <span>Категория</span>
              <select
                className={styles.select}
                value={requestCategoryFilter}
                onChange={(event) => setRequestCategoryFilter(event.target.value)}
              >
                <option value="all">Все категории</option>
                {categories.map((category) => (
                  <option key={category.id} value={String(category.id)}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <span className={styles.muted}>Заявок: {filteredRequests.length}</span>
          </div>

          <div className={styles.board}>
            {REQUEST_STATUSES.map((status) => {
              const items = filteredRequests.filter((request) => request.status === status);
              return (
                <div key={status} className={styles.column}>
                  <div className={styles.columnHeader}>
                    <span>{requestStatusLabel(status)}</span>
                    <span className={styles.columnCount}>{items.length}</span>
                  </div>
                  <div className={styles.columnBody}>
                    {items.map((request) => (
                      <button
                        type="button"
                        key={request.id}
                        className={styles.requestCard}
                        onClick={() => void openRequest(request.id)}
                      >
                        <div className={styles.cardTop}>
                          <span className={styles.badgeInfo}>
                            {request.category ?? 'Без категории'}
                          </span>
                          {request.rating && (
                            <span className={styles.rating}>★ {request.rating.stars}</span>
                          )}
                        </div>
                        <strong className={styles.cardTitle}>Заявка #{request.id}</strong>
                        <p className={styles.cardText}>{request.description}</p>
                        <div className={styles.cardMeta}>
                          <span>
                            {request.apartment_id ? `Кв. ${request.apartment_id}` : 'Без квартиры'}
                          </span>
                          <span>{assigneeLabel(request.assignee_id)}</span>
                        </div>
                        {request.deadline && (
                          <span className={styles.deadline}>до {formatDate(request.deadline)}</span>
                        )}
                      </button>
                    ))}
                    {items.length === 0 && <p className={styles.emptySmall}>Пусто</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'staff' && (
        <section className={styles.section}>
          {isStaff ? (
            <div className={styles.myTasks}>
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2>
                    <AlertTriangle size={18} />
                    Мои инциденты
                  </h2>
                  <span className={styles.muted}>{myIncidents.length}</span>
                </div>
                {myIncidents.length === 0 && (
                  <p className={styles.empty}>Активных инцидентов нет.</p>
                )}
                <div className={styles.taskList}>
                  {myIncidents.map((incident) => (
                    <div key={incident.id} className={styles.taskCard}>
                      <button
                        type="button"
                        className={styles.taskTitle}
                        onClick={() => void openIncident(incident.id)}
                      >
                        <strong>{incident.title}</strong>
                        <span className={incidentStatusClass(incident.status)}>
                          {incidentStatusLabel(incident.status)}
                        </span>
                      </button>
                      <p className={styles.cardText}>{incident.description || 'Без описания'}</p>
                      <div className={styles.cardMeta}>
                        <span>{buildingLabel(incident.building_id)}</span>
                        <span>{formatDate(incident.created_at)}</span>
                      </div>
                      <div className={styles.taskActions}>
                        {incident.status === 'new' && (
                          <button
                            type="button"
                            className={styles.primaryButton}
                            onClick={() => void quickIncidentStatus(incident.id, 'in_progress')}
                          >
                            Взять в работу
                          </button>
                        )}
                        {incident.status === 'in_progress' && (
                          <button
                            type="button"
                            className={styles.successButton}
                            onClick={() => void quickIncidentStatus(incident.id, 'resolved')}
                          >
                            <CheckCircle2 size={16} />
                            Решено
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => void openIncident(incident.id)}
                        >
                          Открыть
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2>
                    <Wrench size={18} />
                    Мои заявки
                  </h2>
                  <span className={styles.muted}>{myRequests.length}</span>
                </div>
                {myRequests.length === 0 && (
                  <p className={styles.empty}>Активных заявок нет.</p>
                )}
                <div className={styles.taskList}>
                  {myRequests.map((request) => (
                    <div key={request.id} className={styles.taskCard}>
                      <button
                        type="button"
                        className={styles.taskTitle}
                        onClick={() => void openRequest(request.id)}
                      >
                        <strong>
                          Заявка #{request.id}: {request.category ?? 'без категории'}
                        </strong>
                        <span className={requestStatusClass(request.status)}>
                          {requestStatusLabel(request.status)}
                        </span>
                      </button>
                      <p className={styles.cardText}>{request.description}</p>
                      <div className={styles.cardMeta}>
                        <span>
                          {request.apartment_id ? `Кв. ${request.apartment_id}` : 'Без квартиры'}
                        </span>
                        {request.deadline && <span>до {formatDate(request.deadline)}</span>}
                      </div>
                      <div className={styles.taskActions}>
                        {request.status !== 'in_progress' && (
                          <button
                            type="button"
                            className={styles.primaryButton}
                            onClick={() => void quickRequestStatus(request.id, 'in_progress')}
                          >
                            Взять в работу
                          </button>
                        )}
                        {request.status === 'in_progress' && (
                          <button
                            type="button"
                            className={styles.successButton}
                            onClick={() => void quickRequestStatus(request.id, 'done')}
                          >
                            <CheckCircle2 size={16} />
                            Выполнено
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => void openRequest(request.id)}
                        >
                          Открыть
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className={styles.note}>
                Специализация и смены в API не хранятся — показана текущая загрузка по
                назначенным задачам.
              </p>
              {isSupport && (
                <p className={styles.note}>
                  API не отдаёт оператору поддержки список сотрудников: в выборе исполнителя
                  доступны только уже назначенные.
                </p>
              )}
              <div className={styles.staffGrid}>
                {people.map((person) => {
                  const personIncidents = incidents.filter(
                    (incident) =>
                      incident.assignee_id === person.id && incident.status !== 'resolved',
                  );
                  const personRequests = requests.filter(
                    (request) =>
                      request.assignee_id === person.id &&
                      !['done', 'closed', 'cancelled'].includes(request.status),
                  );
                  const busy = personIncidents.length + personRequests.length > 0;
                  return (
                    <div key={person.id} className={styles.staffCard}>
                      <div className={styles.staffHeader}>
                        <div className={styles.avatar}>{initials(person.name)}</div>
                        <div className={styles.staffInfo}>
                          <strong>{person.name}</strong>
                          <span className={styles.muted}>
                            <Phone size={13} />
                            {person.phone || 'Телефон не указан'}
                          </span>
                        </div>
                        <span className={busy ? styles.badgeWarn : styles.badgeOk}>
                          {busy ? 'Занят' : 'Свободен'}
                        </span>
                      </div>
                      <div className={styles.staffStats}>
                        <span>
                          Инциденты: <strong>{personIncidents.length}</strong>
                        </span>
                        <span>
                          Заявки: <strong>{personRequests.length}</strong>
                        </span>
                      </div>
                      <div className={styles.taskList}>
                        {personIncidents.map((incident) => (
                          <button
                            type="button"
                            key={`incident-${incident.id}`}
                            className={styles.taskItem}
                            onClick={() => void openIncident(incident.id)}
                          >
                            <AlertTriangle size={14} />
                            <span>{incident.title}</span>
                          </button>
                        ))}
                        {personRequests.map((request) => (
                          <button
                            type="button"
                            key={`request-${request.id}`}
                            className={styles.taskItem}
                            onClick={() => void openRequest(request.id)}
                          >
                            <Wrench size={14} />
                            <span>
                              Заявка #{request.id}: {request.description}
                            </span>
                          </button>
                        ))}
                        {!busy && <p className={styles.emptySmall}>Активных задач нет.</p>}
                      </div>
                    </div>
                  );
                })}
                {people.length === 0 && (
                  <p className={styles.empty}>Исполнители не найдены.</p>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {selectedIncidentId !== null && (
        <Modal title={`Инцидент #${selectedIncidentId}`} onClose={closeIncident}>
          {incidentLoading && <p className={styles.empty}>Загрузка...</p>}
          {incidentModalError && <div className={styles.error}>{incidentModalError}</div>}
          {incidentDetail && (
            <>
              <div className={styles.modalSection}>
                <div className={styles.cardTop}>
                  <span className={levelClass(incidentDetail.level)}>
                    {incidentLevelLabel(incidentDetail.level)}
                  </span>
                  <span className={incidentStatusClass(incidentDetail.status)}>
                    {incidentStatusLabel(incidentDetail.status)}
                  </span>
                </div>
                <h3 className={styles.detailTitle}>{incidentDetail.title}</h3>
                <p className={styles.detailText}>
                  {incidentDetail.description || 'Без описания'}
                </p>
                <div className={styles.detailGrid}>
                  <div>
                    <span>Дом</span>
                    <strong>{buildingLabel(incidentDetail.building_id)}</strong>
                  </div>
                  <div>
                    <span>Исполнитель</span>
                    <strong>{assigneeLabel(incidentDetail.assignee_id)}</strong>
                  </div>
                  <div>
                    <span>Создан</span>
                    <strong>{formatDate(incidentDetail.created_at)}</strong>
                  </div>
                  <div>
                    <span>Срок</span>
                    <strong>{formatDate(incidentDetail.deadline)}</strong>
                  </div>
                  <div>
                    <span>Решён</span>
                    <strong>{formatDate(incidentDetail.resolved_at)}</strong>
                  </div>
                  <div>
                    <span>Источник</span>
                    <strong>
                      {incidentDetail.alarm_id !== null
                        ? `Авария #${incidentDetail.alarm_id}`
                        : 'Создан вручную'}
                    </strong>
                  </div>
                </div>
              </div>

              {incidentDetail.alarms.length > 0 && (
                <div className={styles.modalSection}>
                  <h3>Связанные аварии</h3>
                  <ul className={styles.simpleList}>
                    {incidentDetail.alarms.map((alarm) => (
                      <li key={alarm.id}>
                        <AlertTriangle size={14} />#{alarm.id} · {alarm.type} · {alarm.zone} ·{' '}
                        {formatDate(alarm.created_at)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {canManageIncident && (
                <div className={styles.modalSection}>
                  <h3>Изменить инцидент</h3>
                  <div className={styles.formRow}>
                    <label className={styles.field}>
                      <span>Статус</span>
                      <select
                        className={styles.select}
                        value={incidentForm.status}
                        onChange={(event) =>
                          setIncidentForm({ ...incidentForm, status: event.target.value })
                        }
                      >
                        {INCIDENT_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {incidentStatusLabel(status)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {isAdmin && (
                      <label className={styles.field}>
                        <span>Исполнитель</span>
                        <select
                          className={styles.select}
                          value={incidentForm.assignee_id}
                          onChange={(event) =>
                            setIncidentForm({ ...incidentForm, assignee_id: event.target.value })
                          }
                        >
                          <option value="">Не назначен</option>
                          {people.map((person) => (
                            <option key={person.id} value={String(person.id)}>
                              {person.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {isAdmin && (
                      <label className={styles.field}>
                        <span>Срок</span>
                        <input
                          type="datetime-local"
                          className={styles.input}
                          value={incidentForm.deadline}
                          onChange={(event) =>
                            setIncidentForm({ ...incidentForm, deadline: event.target.value })
                          }
                        />
                      </label>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => void handlePatchIncident()}
                    disabled={incidentSaving}
                  >
                    {incidentSaving ? 'Сохранение...' : 'Сохранить изменения'}
                  </button>
                </div>
              )}

              {isSupport && (
                <p className={styles.note}>
                  Оператор поддержки может просматривать инцидент и делать рассылку жильцам, но
                  менять статус и комментировать нельзя (ограничение API).
                </p>
              )}

              <div className={styles.modalSection}>
                <h3>История и комментарии</h3>
                {incidentDetail.comments.length === 0 ? (
                  <p className={styles.empty}>Комментариев нет.</p>
                ) : (
                  <ul className={styles.commentList}>
                    {incidentDetail.comments.map((comment) => (
                      <li key={comment.id}>
                        <div className={styles.commentHead}>
                          <strong>{commentAuthor(comment.user_id)}</strong>
                          <span>{formatDate(comment.created_at)}</span>
                        </div>
                        <p>{comment.text}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {canCommentIncident && (
                  <form className={styles.inlineForm} onSubmit={handleAddComment}>
                    <input
                      className={styles.input}
                      value={incidentComment}
                      onChange={(event) => setIncidentComment(event.target.value)}
                      placeholder="Добавить комментарий"
                    />
                    <button
                      type="submit"
                      className={styles.secondaryButton}
                      disabled={incidentSaving || !incidentComment.trim()}
                    >
                      Добавить
                    </button>
                  </form>
                )}
              </div>

              {canNotifyIncident && (
                <div className={styles.modalSection}>
                  <h3>Рассылка жильцам</h3>
                  <p className={styles.muted}>
                    Получатели: жильцы {buildingLabel(incidentDetail.building_id)}.
                  </p>
                  <form className={styles.inlineForm} onSubmit={handleNotify}>
                    <input
                      className={styles.input}
                      value={incidentNotifyText}
                      onChange={(event) => setIncidentNotifyText(event.target.value)}
                      placeholder="Текст уведомления"
                    />
                    <button
                      type="submit"
                      className={styles.primaryButton}
                      disabled={incidentSaving || !incidentNotifyText.trim()}
                    >
                      <Send size={16} />
                      Отправить
                    </button>
                  </form>
                  {incidentNotice && <p className={styles.success}>{incidentNotice}</p>}
                </div>
              )}
            </>
          )}
        </Modal>
      )}

      {selectedRequestId !== null && (
        <Modal title={`Заявка #${selectedRequestId}`} onClose={closeRequest}>
          {requestLoading && <p className={styles.empty}>Загрузка...</p>}
          {requestModalError && <div className={styles.error}>{requestModalError}</div>}
          {requestDetail && (
            <>
              <div className={styles.modalSection}>
                <div className={styles.cardTop}>
                  <span className={styles.badgeInfo}>
                    {requestDetail.category ?? 'Без категории'}
                  </span>
                  <span className={requestStatusClass(requestDetail.status)}>
                    {requestStatusLabel(requestDetail.status)}
                  </span>
                  {requestDetail.rating && (
                    <span className={styles.rating}>★ {requestDetail.rating.stars}/5</span>
                  )}
                </div>
                <h3 className={styles.detailTitle}>Заявка #{requestDetail.id}</h3>
                <p className={styles.detailText}>{requestDetail.description}</p>
                <div className={styles.detailGrid}>
                  <div>
                    <span>Квартира</span>
                    <strong>
                      {requestDetail.apartment_id
                        ? `Кв. ${requestDetail.apartment_id}`
                        : 'Не указана'}
                    </strong>
                  </div>
                  <div>
                    <span>Исполнитель</span>
                    <strong>{assigneeLabel(requestDetail.assignee_id)}</strong>
                  </div>
                  <div>
                    <span>Создана</span>
                    <strong>{formatDate(requestDetail.created_at)}</strong>
                  </div>
                  <div>
                    <span>Срок</span>
                    <strong>{formatDate(requestDetail.deadline)}</strong>
                  </div>
                  <div>
                    <span>Закрыта</span>
                    <strong>{formatDate(requestDetail.closed_at)}</strong>
                  </div>
                  <div>
                    <span>Оценка жильца</span>
                    <strong>
                      {requestDetail.rating
                        ? `${requestDetail.rating.stars}/5${
                            requestDetail.rating.comment
                              ? ` — ${requestDetail.rating.comment}`
                              : ''
                          }`
                        : 'Нет оценки'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className={styles.modalSection}>
                <h3>Изменить заявку</h3>
                <div className={styles.formRow}>
                  <label className={styles.field}>
                    <span>Статус</span>
                    <select
                      className={styles.select}
                      value={requestForm.status}
                      onChange={(event) =>
                        setRequestForm({ ...requestForm, status: event.target.value })
                      }
                    >
                      {requestStatusOptions.map((status) => (
                        <option key={status} value={status}>
                          {requestStatusLabel(status)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(isAdmin || isSupport) && (
                    <label className={styles.field}>
                      <span>Исполнитель</span>
                      <select
                        className={styles.select}
                        value={requestForm.assignee_id}
                        onChange={(event) =>
                          setRequestForm({ ...requestForm, assignee_id: event.target.value })
                        }
                      >
                        <option value="">Не назначен</option>
                        {people.map((person) => (
                          <option key={person.id} value={String(person.id)}>
                            {person.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {(isAdmin || isSupport) && (
                    <label className={styles.field}>
                      <span>Срок</span>
                      <input
                        type="datetime-local"
                        className={styles.input}
                        value={requestForm.deadline}
                        onChange={(event) =>
                          setRequestForm({ ...requestForm, deadline: event.target.value })
                        }
                      />
                    </label>
                  )}
                </div>
                {isStaff && (
                  <p className={styles.note}>
                    Исполнитель может менять только статус своей заявки: «В работе» или
                    «Выполнена».
                  </p>
                )}
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => void handlePatchRequest()}
                  disabled={requestSaving}
                >
                  {requestSaving ? 'Сохранение...' : 'Сохранить изменения'}
                </button>
              </div>

              <div className={styles.modalSection}>
                <h3>История статусов</h3>
                {requestDetail.history.length === 0 ? (
                  <p className={styles.empty}>Истории пока нет.</p>
                ) : (
                  <ul className={styles.simpleList}>
                    {requestDetail.history.map((item, index) => (
                      <li key={`${item.ts}-${index}`}>
                        <span className={requestStatusClass(item.status)}>
                          {requestStatusLabel(item.status)}
                        </span>
                        <span className={styles.muted}>{formatDate(item.ts)}</span>
                        <span className={styles.muted}>
                          · {item.user_id ? commentAuthor(item.user_id) : 'система'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className={styles.modalSection}>
                <h3>
                  <MessageSquare size={16} />
                  Комментарии (чат заявки)
                </h3>
                {!requestDetail.chat_id && (
                  <p className={styles.empty}>Чат для этой заявки не создан.</p>
                )}
                {requestDetail.chat_id && isSupport && (
                  <p className={styles.note}>
                    Оператор поддержки не имеет доступа к чату заявки (ограничение API).
                  </p>
                )}
                {requestDetail.chat_id && !isSupport && (
                  <>
                    {chatError && <div className={styles.error}>{chatError}</div>}
                    <ul className={styles.commentList}>
                      {chatMessages.map((message) => (
                        <li
                          key={message.id}
                          className={message.system ? styles.systemMessage : undefined}
                        >
                          <div className={styles.commentHead}>
                            <strong>
                              {message.system
                                ? 'Система'
                                : message.author_id === me?.id
                                  ? 'Вы'
                                  : message.author_id
                                    ? commentAuthor(message.author_id)
                                    : 'Система'}
                            </strong>
                            <span>{formatDate(message.created_at)}</span>
                          </div>
                          <p>
                            {message.deleted ? 'Сообщение удалено' : message.text || 'Вложение'}
                          </p>
                        </li>
                      ))}
                      {chatMessages.length === 0 && !chatError && (
                        <li className={styles.empty}>Сообщений нет.</li>
                      )}
                    </ul>
                    <form className={styles.inlineForm} onSubmit={handleSendChat}>
                      <input
                        className={styles.input}
                        value={chatText}
                        onChange={(event) => setChatText(event.target.value)}
                        placeholder="Написать комментарий"
                      />
                      <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={chatSending || !chatText.trim()}
                      >
                        <Send size={16} />
                        Отправить
                      </button>
                    </form>
                    {isAdmin && (
                      <p className={styles.note}>
                        Администратор читает любой чат, но писать может только если он участник
                        чата.
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

export default IncidentsPage;
