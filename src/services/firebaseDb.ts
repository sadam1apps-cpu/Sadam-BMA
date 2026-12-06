/**
 * Firebase Firestore Service - Primary Database Integration
 * Manages collections, real-time listeners, persistent mutations,
 * and initial seeding for the business management application.
 */

import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  limit,
  writeBatch,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { formatDateOnly } from '../utils/dateFormat';
import { normalizeLoanRecord } from '../utils/loanMath';
import {
  Account,
  BusinessProfile,
  ChatReplyEntry,
  Customer,
  Employee,
  Expense,
  Loan,
  ManualInvoice,
  Product,
  PurchaseOrder,
  Quotation,
  QuoteRequest,
  QuoteRequestStatus,
  QuoteSettings,
  Sale,
  StockMovement,
  Supplier,
} from '../types';

export const COLLECTIONS = {
  BUSINESS_PROFILE: 'businessProfile',
  PRODUCTS: 'products',
  SALES: 'sales',
  MANUAL_INVOICES: 'manualInvoices',
  QUOTATIONS: 'quotations',
  PURCHASE_ORDERS: 'purchaseOrders',
  CUSTOMERS: 'customers',
  SUPPLIERS: 'suppliers',
  EXPENSES: 'expenses',
  EMPLOYEES: 'employees',
  ACCOUNTS: 'accounts',
  STOCK_MOVEMENTS: 'stockMovements',
  QUOTE_REQUESTS: 'quoteRequests',
  QUOTE_SETTINGS: 'quoteSettings',
  LOANS: 'loans',
} as const;

export interface FirestoreDatabaseState {
  profile: BusinessProfile | null;
  products: Product[];
  sales: Sale[];
  manualInvoices: ManualInvoice[];
  quotations: Quotation[];
  purchaseOrders: PurchaseOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  employees: Employee[];
  accounts: Account[];
  stockMovements: StockMovement[];
}

/**
 * Remove undefined values from an object before saving to Firestore,
 * as Firestore throws when encounter undefined fields.
 */
export function cleanForFirestore<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) {
      // If field is barcode or techSpecs, normalize to empty string so it is valid in Firestore schema
      if (key === 'barcode' || key === 'techSpecs') {
        result[key] = '';
      }
      continue;
    }
    if (Array.isArray(val)) {
      result[key] = val.map((item) =>
        item !== null && typeof item === 'object' && !(item instanceof Date)
          ? cleanForFirestore(item)
          : item
      );
    } else if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
      result[key] = cleanForFirestore(val);
    } else {
      result[key] = val;
    }
  }
  return result;
}

// ==========================================
// PROFILE
// ==========================================
export async function saveProfileToFirestore(profile: BusinessProfile): Promise<void> {
  const path = `${COLLECTIONS.BUSINESS_PROFILE}/main`;
  try {
    const cleaned = cleanForFirestore({
      ...profile,
      id: 'main',
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, COLLECTIONS.BUSINESS_PROFILE, 'main'), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==========================================
// PRODUCTS
// ==========================================
export async function saveProductToFirestore(product: Product): Promise<void> {
  const path = `${COLLECTIONS.PRODUCTS}/${product.id}`;
  try {
    const safeProduct: Product = {
      ...product,
      barcode: product.barcode !== undefined && product.barcode !== null ? String(product.barcode).trim() : '',
      techSpecs: product.techSpecs !== undefined && product.techSpecs !== null ? String(product.techSpecs).trim() : '',
    };
    const cleaned = cleanForFirestore(safeProduct);
    await setDoc(doc(db, COLLECTIONS.PRODUCTS, product.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  const path = `${COLLECTIONS.PRODUCTS}/${productId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.PRODUCTS, productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// SALES
// ==========================================
export async function saveSaleToFirestore(sale: Sale): Promise<void> {
  const path = `${COLLECTIONS.SALES}/${sale.id}`;
  try {
    const cleaned = cleanForFirestore(sale);
    await setDoc(doc(db, COLLECTIONS.SALES, sale.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSaleFromFirestore(saleId: string): Promise<void> {
  const path = `${COLLECTIONS.SALES}/${saleId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.SALES, saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// MANUAL INVOICES
// ==========================================
export async function saveManualInvoiceToFirestore(invoice: ManualInvoice): Promise<void> {
  const path = `${COLLECTIONS.MANUAL_INVOICES}/${invoice.id}`;
  try {
    const cleaned = cleanForFirestore({
      ...invoice,
      date: formatDateOnly(invoice.date),
      payments: Array.isArray(invoice.payments)
        ? invoice.payments.map((p) => ({
            ...p,
            date: formatDateOnly(p.date),
          }))
        : [],
    });
    await setDoc(doc(db, COLLECTIONS.MANUAL_INVOICES, invoice.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteManualInvoiceFromFirestore(invoiceId: string): Promise<void> {
  const path = `${COLLECTIONS.MANUAL_INVOICES}/${invoiceId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.MANUAL_INVOICES, invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// MONEY LENDING (LOANS)
// ==========================================
export async function saveLoanToFirestore(loan: Loan): Promise<void> {
  const normalized = normalizeLoanRecord(loan);
  const path = `${COLLECTIONS.LOANS}/${normalized.id}`;
  try {
    const cleaned = cleanForFirestore(normalized);
    await setDoc(doc(db, COLLECTIONS.LOANS, normalized.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLoanFromFirestore(loanId: string): Promise<void> {
  const path = `${COLLECTIONS.LOANS}/${loanId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.LOANS, loanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToLoans(
  onUpdate: (items: Loan[]) => void
): Unsubscribe {
  const loansQuery = query(collection(db, COLLECTIONS.LOANS), limit(300));
  return onSnapshot(
    loansQuery,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        normalizeLoanRecord({ ...docSnap.data(), id: docSnap.id })
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, COLLECTIONS.LOANS);
    }
  );
}

// ==========================================
// QUOTATIONS
// ==========================================
export async function saveQuotationToFirestore(quotation: Quotation): Promise<void> {
  const path = `${COLLECTIONS.QUOTATIONS}/${quotation.id}`;
  try {
    const cleaned = cleanForFirestore({
      ...quotation,
      validUntil: formatDateOnly(quotation.validUntil),
    });
    await setDoc(doc(db, COLLECTIONS.QUOTATIONS, quotation.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteQuotationFromFirestore(quotationId: string): Promise<void> {
  const path = `${COLLECTIONS.QUOTATIONS}/${quotationId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.QUOTATIONS, quotationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// PURCHASE ORDERS
// ==========================================
export async function savePurchaseOrderToFirestore(po: PurchaseOrder): Promise<void> {
  const path = `${COLLECTIONS.PURCHASE_ORDERS}/${po.id}`;
  try {
    const cleaned = cleanForFirestore({
      ...po,
      expectedDeliveryDate: po.expectedDeliveryDate ? formatDateOnly(po.expectedDeliveryDate) : '',
    });
    await setDoc(doc(db, COLLECTIONS.PURCHASE_ORDERS, po.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePurchaseOrderFromFirestore(poId: string): Promise<void> {
  const path = `${COLLECTIONS.PURCHASE_ORDERS}/${poId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.PURCHASE_ORDERS, poId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// CUSTOMERS
// ==========================================
export async function saveCustomerToFirestore(customer: Customer): Promise<void> {
  const path = `${COLLECTIONS.CUSTOMERS}/${customer.id}`;
  try {
    const cleaned = cleanForFirestore(customer);
    await setDoc(doc(db, COLLECTIONS.CUSTOMERS, customer.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==========================================
// SUPPLIERS
// ==========================================
export async function saveSupplierToFirestore(supplier: Supplier): Promise<void> {
  const path = `${COLLECTIONS.SUPPLIERS}/${supplier.id}`;
  try {
    const cleaned = cleanForFirestore(supplier);
    await setDoc(doc(db, COLLECTIONS.SUPPLIERS, supplier.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==========================================
// EXPENSES
// ==========================================
export async function saveExpenseToFirestore(expense: Expense): Promise<void> {
  const path = `${COLLECTIONS.EXPENSES}/${expense.id}`;
  try {
    const cleaned = cleanForFirestore(expense);
    await setDoc(doc(db, COLLECTIONS.EXPENSES, expense.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteExpenseFromFirestore(expenseId: string): Promise<void> {
  const path = `${COLLECTIONS.EXPENSES}/${expenseId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.EXPENSES, expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// EMPLOYEES
// ==========================================
export async function saveEmployeeToFirestore(employee: Employee): Promise<void> {
  const path = `${COLLECTIONS.EMPLOYEES}/${employee.id}`;
  try {
    const cleaned = cleanForFirestore({
      ...employee,
      joinedDate: formatDateOnly(employee.joinedDate),
    });
    await setDoc(doc(db, COLLECTIONS.EMPLOYEES, employee.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEmployeeFromFirestore(employeeId: string): Promise<void> {
  const path = `${COLLECTIONS.EMPLOYEES}/${employeeId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.EMPLOYEES, employeeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// ACCOUNTS
// ==========================================
export async function saveAccountToFirestore(account: Account): Promise<void> {
  const path = `${COLLECTIONS.ACCOUNTS}/${account.id}`;
  try {
    const cleaned = cleanForFirestore(account);
    await setDoc(doc(db, COLLECTIONS.ACCOUNTS, account.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAccountFromFirestore(accountId: string): Promise<void> {
  const path = `${COLLECTIONS.ACCOUNTS}/${accountId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.ACCOUNTS, accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// STOCK MOVEMENTS
// ==========================================
export async function saveStockMovementToFirestore(movement: StockMovement): Promise<void> {
  const path = `${COLLECTIONS.STOCK_MOVEMENTS}/${movement.id}`;
  try {
    const cleaned = cleanForFirestore(movement);
    await setDoc(doc(db, COLLECTIONS.STOCK_MOVEMENTS, movement.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ==========================================
// BATCH SEEDING INITIAL DATABASE
// ==========================================
export async function seedInitialFirestoreData(data: {
  profile: BusinessProfile;
  products: Product[];
  sales: Sale[];
  quotations?: Quotation[];
  purchaseOrders?: PurchaseOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  employees: Employee[];
  accounts: Account[];
  stockMovements: StockMovement[];
}): Promise<void> {
  try {
    // Check if products collection has any docs
    const existingProducts = await getDocs(collection(db, COLLECTIONS.PRODUCTS));
    if (!existingProducts.empty) {
      console.log('Firestore already contains data, skipping auto-seed.');
      return;
    }

    console.log('Seeding initial business data to Firestore main database...');
    const batch = writeBatch(db);

    // Profile
    const profileRef = doc(db, COLLECTIONS.BUSINESS_PROFILE, 'main');
    batch.set(profileRef, cleanForFirestore({ ...data.profile, id: 'main', updatedAt: new Date().toISOString() }));

    // Products
    for (const p of data.products) {
      batch.set(doc(db, COLLECTIONS.PRODUCTS, p.id), cleanForFirestore(p));
    }

    // Accounts
    for (const a of data.accounts) {
      batch.set(doc(db, COLLECTIONS.ACCOUNTS, a.id), cleanForFirestore(a));
    }

    // Employees
    for (const emp of data.employees) {
      batch.set(doc(db, COLLECTIONS.EMPLOYEES, emp.id), cleanForFirestore(emp));
    }

    // Customers
    for (const c of data.customers) {
      batch.set(doc(db, COLLECTIONS.CUSTOMERS, c.id), cleanForFirestore(c));
    }

    // Suppliers
    for (const s of data.suppliers) {
      batch.set(doc(db, COLLECTIONS.SUPPLIERS, s.id), cleanForFirestore(s));
    }

    // Expenses
    for (const exp of data.expenses) {
      batch.set(doc(db, COLLECTIONS.EXPENSES, exp.id), cleanForFirestore(exp));
    }

    // Sales
    for (const sale of data.sales) {
      batch.set(doc(db, COLLECTIONS.SALES, sale.id), cleanForFirestore(sale));
    }

    // Stock movements
    for (const sm of data.stockMovements) {
      batch.set(doc(db, COLLECTIONS.STOCK_MOVEMENTS, sm.id), cleanForFirestore(sm));
    }

    await batch.commit();
    console.log('Successfully seeded initial data to Firestore database.');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch-seed');
  }
}

/**
 * Batch-write records to Firestore using writeBatch (chunks of 400)
 */
export async function batchWriteAllToFirestore(data: {
  profile: BusinessProfile;
  products: Product[];
  sales: Sale[];
  manualInvoices?: ManualInvoice[];
  quotations: Quotation[];
  purchaseOrders: PurchaseOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  employees: Employee[];
  accounts: Account[];
  stockMovements: StockMovement[];
}): Promise<number> {
  const operations: Array<{ collectionName: string; id: string; payload: Record<string, any> }> = [
    {
      collectionName: COLLECTIONS.BUSINESS_PROFILE,
      id: 'main',
      payload: cleanForFirestore({ ...data.profile, id: 'main', updatedAt: new Date().toISOString() }),
    },
    ...data.products.map((p) => ({
      collectionName: COLLECTIONS.PRODUCTS,
      id: p.id,
      payload: cleanForFirestore({
        ...p,
        barcode: p.barcode !== undefined && p.barcode !== null ? String(p.barcode).trim() : '',
        techSpecs: p.techSpecs !== undefined && p.techSpecs !== null ? String(p.techSpecs).trim() : '',
      }),
    })),
    ...data.customers.map((c) => ({ collectionName: COLLECTIONS.CUSTOMERS, id: c.id, payload: cleanForFirestore(c) })),
    ...data.suppliers.map((s) => ({ collectionName: COLLECTIONS.SUPPLIERS, id: s.id, payload: cleanForFirestore(s) })),
    ...data.expenses.map((e) => ({ collectionName: COLLECTIONS.EXPENSES, id: e.id, payload: cleanForFirestore(e) })),
    ...data.employees.map((emp) => ({
      collectionName: COLLECTIONS.EMPLOYEES,
      id: emp.id,
      payload: cleanForFirestore({ ...emp, joinedDate: formatDateOnly(emp.joinedDate) }),
    })),
    ...data.accounts.map((a) => ({ collectionName: COLLECTIONS.ACCOUNTS, id: a.id, payload: cleanForFirestore(a) })),
    ...data.quotations.map((q) => ({
      collectionName: COLLECTIONS.QUOTATIONS,
      id: q.id,
      payload: cleanForFirestore({ ...q, validUntil: formatDateOnly(q.validUntil) }),
    })),
    ...data.sales.map((sa) => ({ collectionName: COLLECTIONS.SALES, id: sa.id, payload: cleanForFirestore(sa) })),
    ...(data.manualInvoices || []).map((mi) => ({
      collectionName: COLLECTIONS.MANUAL_INVOICES,
      id: mi.id,
      payload: cleanForFirestore({
        ...mi,
        date: formatDateOnly(mi.date),
        payments: Array.isArray(mi.payments)
          ? mi.payments.map((p) => ({ ...p, date: formatDateOnly(p.date) }))
          : [],
      }),
    })),
    ...data.purchaseOrders.map((po) => ({
      collectionName: COLLECTIONS.PURCHASE_ORDERS,
      id: po.id,
      payload: cleanForFirestore({
        ...po,
        expectedDeliveryDate: po.expectedDeliveryDate ? formatDateOnly(po.expectedDeliveryDate) : '',
      }),
    })),
    ...data.stockMovements.map((sm) => ({
      collectionName: COLLECTIONS.STOCK_MOVEMENTS,
      id: sm.id,
      payload: cleanForFirestore(sm),
    })),
  ];

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const chunk = operations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.set(doc(db, op.collectionName, op.id), op.payload);
      }
      await batch.commit();
    }
    return operations.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch-sync-all');
  }
}

/**
 * Fetch all documents in a collection once
 */
export async function fetchCollection<T>(collectionName: string): Promise<T[]> {
  try {
    const snap = await getDocs(collection(db, collectionName));
    return snap.docs.map((d) => d.data() as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, collectionName);
  }
}

/**
 * Real-time collection listener adhering to error callback standards
 */
export function subscribeToCollection<T>(
  collectionName: string,
  onUpdate: (items: T[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, collectionName),
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) => docSnap.data() as T);
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, collectionName);
    }
  );
}

/**
 * Real-time single document listener (e.g. for businessProfile/main)
 */
export function subscribeToDocument<T>(
  collectionName: string,
  docId: string,
  onUpdate: (data: T | null) => void
): Unsubscribe {
  const path = `${collectionName}/${docId}`;
  return onSnapshot(
    doc(db, collectionName, docId),
    (docSnap) => {
      if (docSnap.exists()) {
        onUpdate(docSnap.data() as T);
      } else {
        onUpdate(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

// ==========================================
// WEBSITE QUOTE REQUESTS (MESSAGES)
// ==========================================
export function normalizeFirestoreTimestamp(val: any): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? new Date().toISOString() : val.toISOString();
  }
  if (typeof val?.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof val?.seconds === 'number') {
    return new Date(val.seconds * 1000).toISOString();
  }
  if (typeof val === 'number') {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

export function subscribeToQuoteRequests(
  onUpdate: (items: QuoteRequest[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.QUOTE_REQUESTS),
    (snapshot) => {
      const items: QuoteRequest[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, any>;
        const rawStatus = String(data.status || 'new');
        const status: QuoteRequestStatus =
          rawStatus === 'reviewed' || rawStatus === 'quoted' || rawStatus === 'archived'
            ? rawStatus
            : 'new';

        const parsedReplies: ChatReplyEntry[] = Array.isArray(data.chatReplies)
          ? data.chatReplies
              .filter(
                (entry: any) =>
                  entry &&
                  typeof entry === 'object' &&
                  typeof entry.text === 'string' &&
                  entry.text.trim().length > 0
              )
              .slice(0, MAX_LIVE_CHAT_REPLIES)
              .map((entry: any) => ({
                sender: entry.sender === 'visitor' ? 'visitor' : 'staff',
                text: String(entry.text).slice(0, CHAT_REPLY_MAX_LENGTH),
                createdAt: normalizeFirestoreTimestamp(entry.createdAt),
              }))
          : [];

        return {
          id: docSnap.id,
          referenceId: data.referenceId ? String(data.referenceId) : docSnap.id,
          fullName: data.fullName ? String(data.fullName) : '',
          organization: data.organization ? String(data.organization) : '',
          email: data.email ? String(data.email) : '',
          phone: data.phone ? String(data.phone) : '',
          deliveryFormat: data.deliveryFormat ? String(data.deliveryFormat) : '',
          preferredDate: data.preferredDate ? formatDateOnly(data.preferredDate) : '',
          notes: data.notes ? String(data.notes) : '',
          selectedItems: Array.isArray(data.selectedItems)
            ? data.selectedItems.map((item: any) => String(item))
            : [],
          language: data.language ? String(data.language) : 'en',
          status,
          source: data.source ? String(data.source) : 'stech-global-website',
          visitorOnline: Boolean(data.visitorOnline),
          chatClosed: Boolean(data.chatClosed),
          chatReplies: parsedReplies,
          createdAt: normalizeFirestoreTimestamp(data.createdAt),
        };
      });
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLLECTIONS.QUOTE_REQUESTS);
    }
  );
}

export const CHAT_MAX_NOTE_LENGTH = 500;
export const CHAT_REPLY_MAX_LENGTH = 280;
export const MAX_LIVE_CHAT_REPLIES = 8;
export const DEFAULT_MAX_CHATS_STORED = 40;
export const DEFAULT_CHAT_RETENTION_DAYS = 14;

export async function sendLiveChatReplyInFirestore(
  requestId: string,
  sender: 'staff' | 'visitor',
  text: string,
  nextStatus?: QuoteRequestStatus
): Promise<ChatReplyEntry | null> {
  const path = `${COLLECTIONS.QUOTE_REQUESTS}/${requestId}`;
  const cleanText = text.trim().slice(0, CHAT_REPLY_MAX_LENGTH);
  if (!cleanText) return null;

  try {
    const ref = doc(db, COLLECTIONS.QUOTE_REQUESTS, requestId);
    const createdEntry = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('Chat session no longer exists.');
      }
      const data = snap.data() as Record<string, any>;
      if (!data.visitorOnline || data.chatClosed === true) {
        throw new Error('Live reply is unavailable because the visitor is offline or the chat ended.');
      }
      const existingReplies: ChatReplyEntry[] = Array.isArray(data.chatReplies)
        ? data.chatReplies
        : [];
      if (existingReplies.length >= MAX_LIVE_CHAT_REPLIES) {
        throw new Error(`Live reply quota reached (${MAX_LIVE_CHAT_REPLIES}/${MAX_LIVE_CHAT_REPLIES}).`);
      }

      const newEntry: ChatReplyEntry = {
        sender,
        text: cleanText,
        createdAt: new Date().toISOString(),
      };
      const resolvedStatus: QuoteRequestStatus =
        nextStatus ||
        (data.status === 'new' ? 'reviewed' : (data.status as QuoteRequestStatus) || 'reviewed');

      tx.update(ref, {
        chatReplies: [...existingReplies, newEntry],
        status: resolvedStatus,
      });
      return newEntry;
    });
    return createdEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeLiveChatSessionInFirestore(requestId: string): Promise<void> {
  const path = `${COLLECTIONS.QUOTE_REQUESTS}/${requestId}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.QUOTE_REQUESTS, requestId), {
      visitorOnline: false,
      chatClosed: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateQuoteRequestStatusInFirestore(
  requestId: string,
  status: QuoteRequestStatus
): Promise<void> {
  const path = `${COLLECTIONS.QUOTE_REQUESTS}/${requestId}`;
  try {
    await updateDoc(doc(db, COLLECTIONS.QUOTE_REQUESTS, requestId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuoteRequestFromFirestore(requestId: string): Promise<void> {
  const path = `${COLLECTIONS.QUOTE_REQUESTS}/${requestId}`;
  try {
    await deleteDoc(doc(db, COLLECTIONS.QUOTE_REQUESTS, requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteQuoteRequestsBatchFromFirestore(requestIds: string[]): Promise<void> {
  if (!requestIds.length) return;
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < requestIds.length; i += CHUNK_SIZE) {
      const chunk = requestIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, COLLECTIONS.QUOTE_REQUESTS, id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.QUOTE_REQUESTS}/batch-prune`);
  }
}

export function subscribeToQuoteSettings(
  onUpdate: (settings: QuoteSettings) => void
): Unsubscribe {
  const path = `${COLLECTIONS.QUOTE_SETTINGS}/websiteIntake`;
  return onSnapshot(
    doc(db, COLLECTIONS.QUOTE_SETTINGS, 'websiteIntake'),
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Record<string, any>;
        const rawMax = Number(data.maxChatsStored);
        const rawDays = Number(data.chatRetentionDays);
        onUpdate({
          enabled: data.enabled !== false,
          blockedEmails: Array.isArray(data.blockedEmails)
            ? data.blockedEmails.map((e: any) => String(e).trim().toLowerCase()).filter(Boolean)
            : [],
          blockedPhones: Array.isArray(data.blockedPhones)
            ? data.blockedPhones.map((p: any) => String(p).trim()).filter(Boolean)
            : [],
          autoPruneChats: data.autoPruneChats !== false,
          maxChatsStored:
            Number.isFinite(rawMax) && rawMax >= 10 && rawMax <= 200
              ? Math.round(rawMax)
              : DEFAULT_MAX_CHATS_STORED,
          chatRetentionDays:
            Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 90
              ? Math.round(rawDays)
              : DEFAULT_CHAT_RETENTION_DAYS,
          appOnline: data.appOnline === true,
          updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
        });
      } else {
        onUpdate({
          enabled: true,
          blockedEmails: [],
          blockedPhones: [],
          autoPruneChats: true,
          maxChatsStored: DEFAULT_MAX_CHATS_STORED,
          chatRetentionDays: DEFAULT_CHAT_RETENTION_DAYS,
          appOnline: false,
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveQuoteSettingsToFirestore(
  settings: QuoteSettings
): Promise<void> {
  const path = `${COLLECTIONS.QUOTE_SETTINGS}/websiteIntake`;
  try {
    const maxChats = Number(settings.maxChatsStored);
    const retentionDays = Number(settings.chatRetentionDays);
    const cleaned = cleanForFirestore({
      enabled: Boolean(settings.enabled),
      blockedEmails: Array.from(
        new Set(settings.blockedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
      ).slice(0, 200),
      blockedPhones: Array.from(
        new Set(settings.blockedPhones.map((p) => p.trim()).filter(Boolean))
      ).slice(0, 200),
      autoPruneChats: settings.autoPruneChats !== false,
      maxChatsStored:
        Number.isFinite(maxChats) && maxChats >= 10 && maxChats <= 200
          ? Math.round(maxChats)
          : DEFAULT_MAX_CHATS_STORED,
      chatRetentionDays:
        Number.isFinite(retentionDays) && retentionDays >= 1 && retentionDays <= 90
          ? Math.round(retentionDays)
          : DEFAULT_CHAT_RETENTION_DAYS,
      appOnline: Boolean(settings.appOnline),
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, COLLECTIONS.QUOTE_SETTINGS, 'websiteIntake'), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}



