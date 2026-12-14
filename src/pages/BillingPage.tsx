import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Banknote,
  Bell,
  CreditCard,
  FileDown,
  FileText,
  Landmark,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  generateInvoices,
  getDebtors,
  getInvoices,
  getPayments,
  getTariffs,
  openInvoicePdf,
  openReceiptPdf,
  sendInvoiceReminders,
  updateTariffs,
} from '../api/billing';
import type { Debtor, Invoice, Payment } from '../api/billing';
import { getApartments, getBuildings } from '../api/reports';
import type { Apartment, Building } from '../api/reports';
import styles from './BillingPage.module.css';

type SessionUser = {
  id: number;
  login: string;
  name?: string;
  role: string;
};

type Tab = 'invoices' | 'payments' | 'finance';

type TariffForm = {
  water: string;
  power: string;
  maintenance: string;
  garbage: string;
};

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const INVOICE_STATUS_LABELS: Record<string, string> = {
  unpaid: 'К оплате',
  paid: 'Оплачена',
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  succeeded: 'Успешно',
  pending: 'В обработке',
  failed: 'Ошибка',
};

const EMPTY_TARIFFS: TariffForm = {
  water: '',
  power: '',
  maintenance: '',
  garbage: '',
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

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatPeriod(period: string) {
  const [year, month] = period.split('-').map(Number);
  const name = MONTHS[month - 1];
  if (!name || !year) return period;
  return `${name} ${year}`;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatQuantity(value: number) {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(value);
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

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Не удалось выполнить действие.';
}

function tariffValue(value: string) {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function BillingPage() {
  const user = useMemo(() => readCurrentUser(), []);
  const canView = user?.role === 'admin';

  const [tab, setTab] = useState<Tab>('invoices');

  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);

  const [summary, setSummary] = useState<Invoice[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesCursor, setInvoicesCursor] = useState<string | null>(null);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const [apartmentFilter, setApartmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('');

  const [generateOpen, setGenerateOpen] = useState(false);
  const [generatePeriod, setGeneratePeriod] = useState(currentPeriod());
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateSaved, setGenerateSaved] = useState<string | null>(null);

  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsCursor, setPaymentsCursor] = useState<string | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);

  const [tariffsForm, setTariffsForm] = useState<TariffForm>(EMPTY_TARIFFS);
  const [tariffsLoading, setTariffsLoading] = useState(true);
  const [tariffsError, setTariffsError] = useState<string | null>(null);
  const [tariffsSaved, setTariffsSaved] = useState<string | null>(null);
  const [savingTariffs, setSavingTariffs] = useState(false);

  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [debtorsLoading, setDebtorsLoading] = useState(true);
  const [debtorsError, setDebtorsError] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const [reminderSaved, setReminderSaved] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  const loadDictionaries = useCallback(async () => {
    try {
      const [apartmentsData, buildingsData] = await Promise.all([
        getApartments(),
        getBuildings(),
      ]);
      setApartments(apartmentsData.items);
      setBuildings(buildingsData.items);
    } catch {
      // Названия домов и квартир не критичны для работы раздела.
    }
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const data = await getInvoices({ limit: 200 });
      setSummary(data.items);
    } catch {
      // Сводка не должна скрывать ошибку списка квитанций.
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    setInvoicesLoading(true);
    setInvoicesError(null);

    try {
      const data = await getInvoices({
        limit: 200,
        apartment_id: apartmentFilter === 'all' ? undefined : Number(apartmentFilter),
        status: statusFilter === 'all' ? undefined : statusFilter,
        period: periodFilter || undefined,
      });
      setInvoices(data.items);
      setInvoicesCursor(data.next_cursor);
      setExpandedId(null);
    } catch (err) {
      setInvoices([]);
      setInvoicesCursor(null);
      setInvoicesError(errorText(err));
    } finally {
      setInvoicesLoading(false);
    }
  }, [apartmentFilter, statusFilter, periodFilter]);

  const loadPayments = useCallback(async () => {
    setPaymentsLoading(true);
    setPaymentsError(null);

    try {
      const data = await getPayments({ limit: 200 });
      setPayments(data.items);
      setPaymentsCursor(data.next_cursor);
    } catch (err) {
      setPayments([]);
      setPaymentsCursor(null);
      setPaymentsError(errorText(err));
    } finally {
      setPaymentsLoading(false);
    }
  }, []);

  const loadTariffs = useCallback(async () => {
    setTariffsLoading(true);
    setTariffsError(null);

    try {
      const data = await getTariffs();
      setTariffsForm({
        water: String(data.water),
        power: String(data.power),
        maintenance: String(data.maintenance),
        garbage: String(data.garbage),
      });
    } catch (err) {
      setTariffsError(errorText(err));
    } finally {
      setTariffsLoading(false);
    }
  }, []);

  const loadDebtors = useCallback(async () => {
    setDebtorsLoading(true);
    setDebtorsError(null);

    try {
      const data = await getDebtors();
      setDebtors(data.items);
    } catch (err) {
      setDebtors([]);
      setDebtorsError(errorText(err));
    } finally {
      setDebtorsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canView) return;

    const timer = window.setTimeout(() => {
      void loadDictionaries();
      void loadSummary();
      void loadPayments();
      void loadTariffs();
      void loadDebtors();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [canView, loadDictionaries, loadSummary, loadPayments, loadTariffs, loadDebtors]);

  useEffect(() => {
    if (!canView) return;

    const timer = window.setTimeout(() => {
      void loadInvoices();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [canView, loadInvoices]);

  const buildingById = useMemo(
    () => new Map(buildings.map((building) => [building.id, building])),
    [buildings],
  );

  const apartmentById = useMemo(
    () => new Map(apartments.map((apartment) => [apartment.id, apartment])),
    [apartments],
  );

  const apartmentLabel = (apartmentId: number) => {
    const apartment = apartmentById.get(apartmentId);
    if (!apartment) return `Квартира #${apartmentId}`;
    const building = buildingById.get(apartment.building_id);
    return `${building?.name ?? `Дом ${apartment.building_id}`}, кв. ${apartment.number}`;
  };

  const stats = useMemo(() => {
    const unpaid = summary.filter((invoice) => invoice.status !== 'paid');
    const paid = summary.filter((invoice) => invoice.status === 'paid');

    return {
      total: summary.length,
      unpaidCount: unpaid.length,
      unpaidAmount: unpaid.reduce((sum, invoice) => sum + invoice.amount, 0),
      paidAmount: paid.reduce((sum, invoice) => sum + invoice.amount, 0),
    };
  }, [summary]);

  const debtTotal = useMemo(
    () => debtors.reduce((sum, debtor) => sum + debtor.debt, 0),
    [debtors],
  );

  const filtersActive =
    apartmentFilter !== 'all' || statusFilter !== 'all' || periodFilter !== '';

  const handleRefresh = () => {
    if (!canView) return;

    setActionError(null);
    void loadSummary();
    void loadInvoices();
    void loadPayments();
    void loadTariffs();
    void loadDebtors();
  };

  const handleLoadMoreInvoices = async () => {
    if (!invoicesCursor) return;

    setInvoicesLoading(true);
    try {
      const data = await getInvoices({
        limit: 200,
        cursor: invoicesCursor,
        apartment_id: apartmentFilter === 'all' ? undefined : Number(apartmentFilter),
        status: statusFilter === 'all' ? undefined : statusFilter,
        period: periodFilter || undefined,
      });
      setInvoices((prev) => [...prev, ...data.items]);
      setInvoicesCursor(data.next_cursor);
    } catch (err) {
      setInvoicesError(errorText(err));
    } finally {
      setInvoicesLoading(false);
    }
  };

  const handleLoadMorePayments = async () => {
    if (!paymentsCursor) return;

    setPaymentsLoading(true);
    try {
      const data = await getPayments({ limit: 200, cursor: paymentsCursor });
      setPayments((prev) => [...prev, ...data.items]);
      setPaymentsCursor(data.next_cursor);
    } catch (err) {
      setPaymentsError(errorText(err));
    } finally {
      setPaymentsLoading(false);
    }
  };

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!generatePeriod) {
      setGenerateError('Укажите период в формате ГГГГ-ММ.');
      return;
    }

    setGenerating(true);
    setGenerateError(null);
    setGenerateSaved(null);

    try {
      const result = await generateInvoices(generatePeriod);
      setGenerateSaved(
        result.created > 0
          ? `Создано квитанций: ${result.created}.`
          : 'За выбранный период квитанции уже сформированы.',
      );
      await Promise.all([loadInvoices(), loadSummary(), loadDebtors()]);
    } catch (err) {
      setGenerateError(errorText(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveTariffs = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const payload = {
      water: tariffValue(tariffsForm.water),
      power: tariffValue(tariffsForm.power),
      maintenance: tariffValue(tariffsForm.maintenance),
      garbage: tariffValue(tariffsForm.garbage),
    };

    if (
      payload.water === null ||
      payload.power === null ||
      payload.maintenance === null ||
      payload.garbage === null ||
      payload.water < 0 ||
      payload.power < 0 ||
      payload.maintenance < 0 ||
      payload.garbage < 0
    ) {
      setTariffsError('Укажите неотрицательные числовые значения тарифов.');
      setTariffsSaved(null);
      return;
    }

    setSavingTariffs(true);
    setTariffsError(null);
    setTariffsSaved(null);

    try {
      const data = await updateTariffs({
        water: payload.water,
        power: payload.power,
        maintenance: payload.maintenance,
        garbage: payload.garbage,
      });
      setTariffsForm({
        water: String(data.water),
        power: String(data.power),
        maintenance: String(data.maintenance),
        garbage: String(data.garbage),
      });
      setTariffsSaved('Тарифы сохранены.');
    } catch (err) {
      setTariffsError(errorText(err));
    } finally {
      setSavingTariffs(false);
    }
  };

  const handleRemind = async () => {
    setReminding(true);
    setDebtorsError(null);
    setReminderSaved(null);

    try {
      const result = await sendInvoiceReminders();
      setReminderSaved(`Отправлено уведомлений: ${result.sent}.`);
    } catch (err) {
      setDebtorsError(errorText(err));
    } finally {
      setReminding(false);
    }
  };

  const handleInvoicePdf = async (invoiceId: number) => {
    setActionError(null);
    try {
      await openInvoicePdf(invoiceId);
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const handleReceiptPdf = async (paymentId: number) => {
    setActionError(null);
    try {
      await openReceiptPdf(paymentId);
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Начисления</h1>
          <p>Квитанции, тарифы, задолженности и история платежей.</p>
        </div>
        <div className={styles.headerActions}>
          {canView && (
            <button type="button" className={styles.secondaryButton} onClick={handleRefresh}>
              <RefreshCw size={16} />
              Обновить
            </button>
          )}
        </div>
      </header>

      {actionError && <div className={styles.error}>{actionError}</div>}

      {!canView ? (
        <div className={styles.locked}>
          <Lock size={18} />
          <span>
            Раздел доступен роли admin. Квитанции, платежи и тарифы API отдаёт только
            администратору — для других ролей возвращается 403.
          </span>
        </div>
      ) : (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span>Квитанций</span>
              <strong>{stats.total}</strong>
            </div>
            <div className={styles.statCard}>
              <span>К оплате</span>
              <strong>{formatMoney(stats.unpaidAmount)}</strong>
              <span className={styles.statHint}>{stats.unpaidCount} квитанций</span>
            </div>
            <div className={styles.statCard}>
              <span>Оплачено</span>
              <strong>{formatMoney(stats.paidAmount)}</strong>
            </div>
            <div className={styles.statCard}>
              <span>Задолженность</span>
              <strong>{formatMoney(debtTotal)}</strong>
              <span className={styles.statHint}>{debtors.length} квартир</span>
            </div>
          </div>

          <div className={styles.tabs}>
            <button
              type="button"
              className={tab === 'invoices' ? styles.tabActive : styles.tab}
              onClick={() => setTab('invoices')}
            >
              Квитанции
            </button>
            <button
              type="button"
              className={tab === 'payments' ? styles.tabActive : styles.tab}
              onClick={() => setTab('payments')}
            >
              Платежи
            </button>
            <button
              type="button"
              className={tab === 'finance' ? styles.tabActive : styles.tab}
              onClick={() => setTab('finance')}
            >
              Тарифы и должники
            </button>
          </div>

          {tab === 'invoices' && (
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>
                    <Receipt size={18} />
                  </span>
                  <h2>Квитанции</h2>
                  <span className={styles.countBadge}>{invoices.length}</span>
                </div>
                <div className={styles.cardActions}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => {
                      setGenerateOpen((open) => !open);
                      setGenerateError(null);
                      setGenerateSaved(null);
                    }}
                  >
                    <Plus size={16} />
                    Сформировать
                  </button>
                </div>
              </div>

              {generateOpen && (
                <form className={styles.inlineForm} onSubmit={handleGenerate}>
                  <div className={styles.inlineFormRow}>
                    <label className={styles.field}>
                      Период
                      <input
                        type="month"
                        className={styles.input}
                        value={generatePeriod}
                        onChange={(event) => setGeneratePeriod(event.target.value)}
                      />
                    </label>
                    <button type="submit" className={styles.primaryButton} disabled={generating}>
                      {generating ? 'Формируем...' : 'Сформировать квитанции'}
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => setGenerateOpen(false)}
                    >
                      Отмена
                    </button>
                  </div>
                  <p className={styles.muted}>
                    Квитанции собираются из показаний счётчиков и действующих тарифов.
                    Повторно за период не создаются.
                  </p>
                  {generateError && <div className={styles.error}>{generateError}</div>}
                  {generateSaved && <div className={styles.success}>{generateSaved}</div>}
                </form>
              )}

              <div className={styles.filters}>
                <label className={styles.filterField}>
                  Квартира
                  <select
                    className={styles.select}
                    value={apartmentFilter}
                    onChange={(event) => setApartmentFilter(event.target.value)}
                  >
                    <option value="all">Все квартиры</option>
                    {apartments.map((apartment) => (
                      <option key={apartment.id} value={apartment.id}>
                        {apartmentLabel(apartment.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.filterField}>
                  Статус
                  <select
                    className={styles.select}
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                  >
                    <option value="all">Все</option>
                    <option value="unpaid">К оплате</option>
                    <option value="paid">Оплаченные</option>
                  </select>
                </label>
                <label className={styles.filterField}>
                  Период
                  <input
                    type="month"
                    className={styles.input}
                    value={periodFilter}
                    onChange={(event) => setPeriodFilter(event.target.value)}
                  />
                </label>
                {filtersActive && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => {
                      setApartmentFilter('all');
                      setStatusFilter('all');
                      setPeriodFilter('');
                    }}
                  >
                    Сбросить
                  </button>
                )}
              </div>

              {invoicesError && <div className={styles.error}>{invoicesError}</div>}

              {invoicesLoading && invoices.length === 0 ? (
                <p className={styles.muted}>Загрузка квитанций...</p>
              ) : invoices.length === 0 ? (
                <p className={styles.muted}>
                  Квитанций нет. Сформируйте их за нужный период.
                </p>
              ) : (
                <>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>№</th>
                          <th>Квартира</th>
                          <th>Период</th>
                          <th className={styles.num}>Сумма</th>
                          <th>Статус</th>
                          <th>Создана</th>
                          <th>Оплачена</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.map((invoice) => (
                          <Fragment key={invoice.id}>
                            <tr>
                              <td>#{invoice.id}</td>
                              <td>{apartmentLabel(invoice.apartment_id)}</td>
                              <td>{formatPeriod(invoice.period)}</td>
                              <td className={styles.num}>{formatMoney(invoice.amount)}</td>
                              <td>
                                <span
                                  className={
                                    invoice.status === 'paid'
                                      ? styles.badgePaid
                                      : styles.badgeUnpaid
                                  }
                                >
                                  {INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status}
                                </span>
                              </td>
                              <td>{formatDate(invoice.created_at)}</td>
                              <td>{formatDate(invoice.paid_at)}</td>
                              <td className={styles.actionsCell}>
                                <button
                                  type="button"
                                  className={styles.iconButton}
                                  title="Открыть PDF"
                                  aria-label="Открыть PDF"
                                  onClick={() => void handleInvoicePdf(invoice.id)}
                                >
                                  <FileDown size={16} />
                                </button>
                                <button
                                  type="button"
                                  className={styles.iconButton}
                                  title="Состав квитанции"
                                  aria-label="Состав квитанции"
                                  onClick={() =>
                                    setExpandedId((prev) =>
                                      prev === invoice.id ? null : invoice.id,
                                    )
                                  }
                                >
                                  <FileText size={16} />
                                </button>
                              </td>
                            </tr>
                            {expandedId === invoice.id && (
                              <tr>
                                <td colSpan={8}>
                                  <div className={styles.itemsBox}>
                                    <table className={styles.itemsTable}>
                                      <thead>
                                        <tr>
                                          <th>Услуга</th>
                                          <th className={styles.num}>Количество</th>
                                          <th>Ед.</th>
                                          <th className={styles.num}>Тариф</th>
                                          <th className={styles.num}>Сумма</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {invoice.items.map((item) => (
                                          <tr key={item.name}>
                                            <td>{item.name}</td>
                                            <td className={styles.num}>
                                              {formatQuantity(item.quantity)}
                                            </td>
                                            <td>{item.unit}</td>
                                            <td className={styles.num}>
                                              {formatMoney(item.price)}
                                            </td>
                                            <td className={styles.num}>
                                              {formatMoney(item.amount)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                      <tfoot>
                                        <tr>
                                          <td colSpan={4}>Итого</td>
                                          <td className={styles.num}>
                                            {formatMoney(invoice.amount)}
                                          </td>
                                        </tr>
                                      </tfoot>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {invoicesCursor && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handleLoadMoreInvoices()}
                      disabled={invoicesLoading}
                    >
                      {invoicesLoading ? 'Загрузка...' : 'Показать ещё'}
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {tab === 'payments' && (
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                  <span className={styles.cardIcon}>
                    <CreditCard size={18} />
                  </span>
                  <h2>История платежей</h2>
                  <span className={styles.countBadge}>{payments.length}</span>
                </div>
              </div>

              {paymentsError && <div className={styles.error}>{paymentsError}</div>}

              {paymentsLoading && payments.length === 0 ? (
                <p className={styles.muted}>Загрузка платежей...</p>
              ) : payments.length === 0 ? (
                <p className={styles.muted}>Платежей ещё нет.</p>
              ) : (
                <>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Чек</th>
                          <th>Квитанция</th>
                          <th>Квартира</th>
                          <th className={styles.num}>Сумма</th>
                          <th>Провайдер</th>
                          <th>Статус</th>
                          <th>Дата</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((payment) => (
                          <tr key={payment.payment_id}>
                            <td>#{payment.payment_id}</td>
                            <td>#{payment.invoice_id}</td>
                            <td>{apartmentLabel(payment.apartment_id)}</td>
                            <td className={styles.num}>{formatMoney(payment.amount)}</td>
                            <td>{payment.provider}</td>
                            <td>
                              <span
                                className={
                                  payment.status === 'succeeded'
                                    ? styles.badgePaid
                                    : styles.badgeUnpaid
                                }
                              >
                                {PAYMENT_STATUS_LABELS[payment.status] ?? payment.status}
                              </span>
                            </td>
                            <td>{formatDate(payment.created_at)}</td>
                            <td className={styles.actionsCell}>
                              <button
                                type="button"
                                className={styles.iconButton}
                                title="Открыть чек"
                                aria-label="Открыть чек"
                                onClick={() => void handleReceiptPdf(payment.payment_id)}
                              >
                                <FileDown size={16} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {paymentsCursor && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handleLoadMorePayments()}
                      disabled={paymentsLoading}
                    >
                      {paymentsLoading ? 'Загрузка...' : 'Показать ещё'}
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {tab === 'finance' && (
            <div className={styles.financeGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitle}>
                    <span className={styles.cardIcon}>
                      <Banknote size={18} />
                    </span>
                    <h2>Тарифы</h2>
                  </div>
                </div>

                {tariffsLoading ? (
                  <p className={styles.muted}>Загрузка тарифов...</p>
                ) : (
                  <form className={styles.form} onSubmit={handleSaveTariffs}>
                    <div className={styles.tariffGrid}>
                      <label className={styles.field}>
                        Водоснабжение, ₽/м³
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className={styles.input}
                          value={tariffsForm.water}
                          onChange={(event) =>
                            setTariffsForm((prev) => ({ ...prev, water: event.target.value }))
                          }
                        />
                      </label>
                      <label className={styles.field}>
                        Электричество, ₽/кВт·ч
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className={styles.input}
                          value={tariffsForm.power}
                          onChange={(event) =>
                            setTariffsForm((prev) => ({ ...prev, power: event.target.value }))
                          }
                        />
                      </label>
                      <label className={styles.field}>
                        Содержание дома, ₽/мес
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className={styles.input}
                          value={tariffsForm.maintenance}
                          onChange={(event) =>
                            setTariffsForm((prev) => ({
                              ...prev,
                              maintenance: event.target.value,
                            }))
                          }
                        />
                      </label>
                      <label className={styles.field}>
                        Вывоз мусора, ₽/мес
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className={styles.input}
                          value={tariffsForm.garbage}
                          onChange={(event) =>
                            setTariffsForm((prev) => ({ ...prev, garbage: event.target.value }))
                          }
                        />
                      </label>
                    </div>

                    {tariffsError && <div className={styles.error}>{tariffsError}</div>}
                    {tariffsSaved && <div className={styles.success}>{tariffsSaved}</div>}

                    <button type="submit" className={styles.primaryButton} disabled={savingTariffs}>
                      {savingTariffs ? 'Сохраняем...' : 'Сохранить тарифы'}
                    </button>
                    <p className={styles.muted}>
                      Тарифы применяются к новым квитанциям.
                    </p>
                  </form>
                )}
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitle}>
                    <span className={styles.cardIcon}>
                      <Users size={18} />
                    </span>
                    <h2>Должники</h2>
                    <span className={styles.countBadge}>{debtors.length}</span>
                  </div>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => void handleRemind()}
                    disabled={reminding || debtors.length === 0}
                  >
                    <Bell size={16} />
                    {reminding ? 'Отправляем...' : 'Напомнить всем'}
                  </button>
                </div>

                {debtorsError && <div className={styles.error}>{debtorsError}</div>}
                {reminderSaved && <div className={styles.success}>{reminderSaved}</div>}

                {debtorsLoading ? (
                  <p className={styles.muted}>Загрузка задолженностей...</p>
                ) : debtors.length === 0 ? (
                  <p className={styles.muted}>Должников нет.</p>
                ) : (
                  <>
                    <div className={styles.debtorList}>
                      {debtors.map((debtor) => (
                        <div key={debtor.apartment_id} className={styles.debtorItem}>
                          <div className={styles.debtorTop}>
                            <strong>{apartmentLabel(debtor.apartment_id)}</strong>
                            <span className={styles.debtAmount}>{formatMoney(debtor.debt)}</span>
                          </div>
                          <span className={styles.muted}>
                            {debtor.residents.length > 0
                              ? debtor.residents.join(', ')
                              : 'Жильцы не указаны'}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className={styles.debtTotal}>
                      <Landmark size={16} />
                      <span>Итого долг: {formatMoney(debtTotal)}</span>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default BillingPage;
