
import {
  auth, db,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  collection, doc, setDoc, addDoc, getDocs,
  updateDoc, deleteDoc, query, orderBy, serverTimestamp
} from "./firebase.js";

const app = document.getElementById("app");

let currentUser = null;
let isAdmin = false;
let transactions = [];
let currentPage = "Главная";
let currency = localStorage.getItem("moneyCurrency") || "EUR";
let darkMode = localStorage.getItem("moneyTheme") === "dark";

const currencies = ["EUR", "USD", "GBP", "RUB", "PLN", "UAH"];
const categories = {
  income: ["Зарплата", "Подарок", "Подработка", "Инвестиции", "Другое"],
  expense: ["Продукты", "Транспорт", "Развлечения", "Покупки", "Здоровье", "Учёба", "Подписки", "Дом", "Другое"]
};

const money = (amount, cur = currency) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: cur
  }).format(Number(amount) || 0);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]);
}

function applyTheme() {
  document.body.style.background = darkMode ? "#11131a" : "#f4f5f9";
  document.body.style.color = darkMode ? "#f5f5f5" : "#171923";
  document.documentElement.style.setProperty("--surface", darkMode ? "#1d202a" : "#ffffff");
  document.documentElement.style.setProperty("--text", darkMode ? "#f5f5f5" : "#171923");
  document.documentElement.style.setProperty("--border", darkMode ? "#303442" : "#eceef3");
}

function showAuth() {
  app.innerHTML = `
    <div class="auth-wrap">
      <div class="card auth-card">
        <div class="logo">Money<span>Web</span></div>
        <h1 id="authTitle">Добро пожаловать!</h1>
        <p class="subtitle" id="authSubtitle">Войди в свой финансовый кабинет</p>
        <form id="authForm">
          <div class="form-group">
            <label>Email</label>
            <input id="email" type="email" placeholder="name@example.com" required>
          </div>
          <div class="form-group">
            <label>Пароль</label>
            <input id="password" type="password" placeholder="Минимум 6 символов" minlength="6" required>
          </div>
          <button class="primary-btn" id="authSubmit" style="width:100%">Войти</button>
        </form>
        <p id="authError" class="red"></p>
        <button class="secondary-btn" id="toggleAuth" style="width:100%;margin-top:12px">Создать аккаунт</button>
        <button class="secondary-btn" id="forgotPassword" style="width:100%;margin-top:10px">Забыли пароль?</button>
      </div>
    </div>`;

  let register = false;

  document.getElementById("toggleAuth").onclick = () => {
    register = !register;
    document.getElementById("authTitle").textContent = register ? "Создать аккаунт" : "Добро пожаловать!";
    document.getElementById("authSubtitle").textContent = register ? "Зарегистрируйся в MoneyWeb" : "Войди в свой финансовый кабинет";
    document.getElementById("authSubmit").textContent = register ? "Зарегистрироваться" : "Войти";
    document.getElementById("toggleAuth").textContent = register ? "Уже есть аккаунт? Войти" : "Создать аккаунт";
  };

  document.getElementById("authForm").onsubmit = async e => {
    e.preventDefault();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const error = document.getElementById("authError");
    const submit = document.getElementById("authSubmit");

    submit.disabled = true;
    submit.textContent = "Подождите...";

    try {
      if (register) {
        const result = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, "users", result.user.uid), {
          email,
          createdAt: serverTimestamp(),
          currency
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      error.textContent = authErrorMessage(err.code);
      submit.disabled = false;
      submit.textContent = register ? "Зарегистрироваться" : "Войти";
    }
  };

  document.getElementById("forgotPassword").onclick = async () => {
    const email = document.getElementById("email").value.trim();
    if (!email) return alert("Сначала введи свой Email");
    try {
      await sendPasswordResetEmail(auth, email);
      alert("Письмо для сброса пароля отправлено!");
    } catch (err) {
      alert(authErrorMessage(err.code));
    }
  };
}

function authErrorMessage(code) {
  const messages = {
    "auth/email-already-in-use": "Этот Email уже зарегистрирован.",
    "auth/invalid-email": "Неверный Email.",
    "auth/weak-password": "Пароль должен содержать минимум 6 символов.",
    "auth/invalid-credential": "Неверный Email или пароль.",
    "auth/network-request-failed": "Проверь подключение к интернету."
  };
  return messages[code] || "Ошибка: " + code;
}

async function loadTransactions() {
  const ref = collection(db, "users", currentUser.uid, "transactions");
  const result = await getDocs(query(ref, orderBy("createdAt", "desc")));
  transactions = result.docs.map(item => ({ id: item.id, ...item.data() }));
}

function totals() {
  const income = transactions
    .filter(t => t.type === "income" && t.currency === currency)
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const expense = transactions
    .filter(t => t.type === "expense" && t.currency === currency)
    .reduce((sum, t) => sum + Number(t.amount), 0);

  return { income, expense, balance: income - expense };
}

function shell(content) {
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="logo">Money<span>Web</span></div>
        <nav class="nav">
         ${(
  isAdmin
    ? ["Главная", "Операции", "История", "Статистика", "Настройки", "Админ-панель"]
    : ["Главная", "Операции", "История", "Статистика", "Настройки"]
).map(page =>
  `<button class="${currentPage === page ? "active" : ""}" data-page="${page}">${page}</button>`
).join("")}
        </nav>
        <div style="margin-top:auto">
          <div class="muted">${escapeHTML(currentUser.email)}</div>
          <button class="secondary-btn" id="logout" style="width:100%;margin-top:12px">Выйти из аккаунта</button>
        </div>
      </aside>
      <main class="main">
        ${content}
      </main>
    </div>`;

  document.querySelectorAll("[data-page]").forEach(button => {
    button.onclick = () => {
      currentPage = button.dataset.page;
      render();
    };
  });

  document.getElementById("logout").onclick = async () => {
    await signOut(auth);
  };
}

function header(title, subtitle) {
  return `<div class="topbar">
    <div><h1>${title}</h1><div class="subtitle">${subtitle}</div></div>
    <button class="primary-btn" id="quickAdd">+ Добавить</button>
  </div>`;
}

function dashboard() {
  const t = totals();
  const recent = transactions.slice(0, 5);

  return header("Главная", "Твой финансовый обзор") + `
    <div class="stats-grid">
      <div class="card balance-card">
        <div class="muted">Баланс в ${currency}</div>
        <div class="balance">${money(t.balance)}</div>
        <div class="muted">Доходы минус расходы</div>
      </div>
      <div class="card">
        <div class="stat-label">Доходы</div>
        <div class="stat-value green">${money(t.income)}</div>
      </div>
      <div class="card">
        <div class="stat-label">Расходы</div>
        <div class="stat-value red">${money(t.expense)}</div>
      </div>
    </div>
    <div class="content-grid">
      <section class="card">
        <h2 class="section-title">Последние операции</h2>
        ${recent.length ? recent.map(transactionHTML).join("") : `<p class="subtitle">Пока операций нет. Добавь первую!</p>`}
      </section>
      <section class="card">
        <h2 class="section-title">Быстрый доступ</h2>
        <p class="subtitle">Управляй своими финансами в одном месте.</p>
        <button class="primary-btn" id="goOperations">Добавить операцию</button>
        <button class="secondary-btn" id="goStats" style="margin-top:10px">Открыть статистику</button>
      </section>
    </div>`;
}

function transactionHTML(t) {
  return `<div class="transaction">
    <div>
      <div class="transaction-name">${escapeHTML(t.title)}</div>
      <div class="muted">${escapeHTML(t.category)} · ${escapeHTML(t.date || "")}</div>
    </div>
    <strong class="${t.type === "income" ? "green" : "red"}">
      ${t.type === "income" ? "+" : "−"}${money(t.amount, t.currency)}
    </strong>
  </div>`;
}

function operations() {
  return header("Операции", "Добавляй доходы и расходы") + `
    <section class="card">
      <h2 class="section-title">Новая операция</h2>
      <form id="transactionForm">
        <div class="form-group">
          <label>Тип</label>
          <select id="type">
            <option value="expense">Расход</option>
            <option value="income">Доход</option>
          </select>
        </div>
        <div class="form-group">
          <label>Название</label>
          <input id="title" placeholder="Например, Покупка продуктов" required>
        </div>
        <div class="form-group">
          <label>Сумма</label>
          <input id="amount" type="number" min="0.01" step="0.01" placeholder="0.00" required>
        </div>
        <div class="form-group">
          <label>Валюта</label>
          <select id="transactionCurrency">${currencies.map(c => `<option ${c === currency ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>
        <div class="form-group">
          <label>Категория</label>
          <select id="category"></select>
        </div>
        <div class="form-group">
          <label>Дата</label>
          <input id="date" type="date" value="${new Date().toISOString().slice(0, 10)}" required>
        </div>
        <button class="primary-btn">Сохранить операцию</button>
      </form>
    </section>
    <section class="card" style="margin-top:20px">
      <h2 class="section-title">Все операции</h2>
      ${transactions.length ? transactions.map(t => `
        <div class="transaction">
          <div>${transactionHTML(t)}</div>
          <button class="secondary-btn" data-delete="${t.id}">Удалить</button>
        </div>`).join("") : `<p class="subtitle">Операций пока нет.</p>`}
    </section>`;
}

function historyPage() {
  return header("История", "Все твои финансовые события") + `
    <section class="card">
      ${transactions.length ? transactions.map(transactionHTML).join("") : `<p class="subtitle">История пока пуста.</p>`}
    </section>`;
}

function statistics() {
  const t = totals();
  const total = t.income + t.expense;
  const incomePercent = total ? t.income / total * 100 : 50;
  const expensePercent = total ? t.expense / total * 100 : 50;

  const expenses = {};
  transactions.filter(x => x.type === "expense" && x.currency === currency)
    .forEach(x => expenses[x.category] = (expenses[x.category] || 0) + Number(x.amount));

  return header("Статистика", "Анализ доходов и расходов") + `
    <div class="stats-grid">
      <div class="card"><div class="stat-label">Доходы</div><div class="stat-value green">${money(t.income)}</div></div>
      <div class="card"><div class="stat-label">Расходы</div><div class="stat-value red">${money(t.expense)}</div></div>
      <div class="card"><div class="stat-label">Баланс</div><div class="stat-value">${money(t.balance)}</div></div>
    </div>
    <section class="card">
      <h2 class="section-title">Доходы и расходы</h2>
      <div style="height:22px;border-radius:20px;overflow:hidden;background:#eee;display:flex">
        <div style="width:${incomePercent}%;background:#20b982"></div>
        <div style="width:${expensePercent}%;background:#ef6472"></div>
      </div>
      <p class="green">Доходы: ${incomePercent.toFixed(1)}%</p>
      <p class="red">Расходы: ${expensePercent.toFixed(1)}%</p>
    </section>
    <section class="card" style="margin-top:20px">
      <h2 class="section-title">Расходы по категориям</h2>
      ${Object.entries(expenses).length ? Object.entries(expenses).sort((a,b) => b[1]-a[1]).map(([name, value]) => `
        <div class="transaction"><span>${escapeHTML(name)}</span><strong>${money(value)}</strong></div>`).join("") : `<p class="subtitle">Пока нет расходов в ${currency}.</p>`}
    </section>`;
}

function settings() {
  return header("Настройки", "Настрой MoneyWeb под себя") + `
    <section class="card">
      <h2 class="section-title">Основная валюта</h2>
      <div class="form-group">
        <select id="mainCurrency">${currencies.map(c => `<option ${c === currency ? "selected" : ""}>${c}</option>`).join("")}</select>
      </div>
      <h2 class="section-title" style="margin-top:25px">Оформление</h2>
      <button class="secondary-btn" id="themeToggle">${darkMode ? "Включить светлую тему" : "Включить тёмную тему"}</button>
      <h2 class="section-title" style="margin-top:25px">Экспорт</h2>
      <button class="secondary-btn" id="exportCSV">Скачать историю CSV</button>
      <h2 class="section-title" style="margin-top:25px">Аккаунт</h2>
      <p class="subtitle">${escapeHTML(currentUser.email)}</p>
      <button class="secondary-btn" id="deleteAccount">Удалить аккаунт</button>
    </section>`;
}

async function saveTransaction(e) {
  e.preventDefault();
  const amount = Number(document.getElementById("amount").value);
  if (!Number.isFinite(amount) || amount <= 0) return alert("Введи корректную сумму.");

  const data = {
    type: document.getElementById("type").value,
    title: document.getElementById("title").value.trim(),
    amount,
    currency: document.getElementById("transactionCurrency").value,
    category: document.getElementById("category").value,
    date: document.getElementById("date").value,
    createdAt: serverTimestamp()
  };

  if (!data.title) return alert("Введи название операции.");

  try {
    await addDoc(collection(db, "users", currentUser.uid, "transactions"), data);
    await loadTransactions();
    currentPage = "История";
    render();
  } catch (err) {
    alert("Не удалось сохранить операцию: " + err.message);
  }
}

function downloadCSV() {
  const rows = [["Дата", "Название", "Тип", "Категория", "Сумма", "Валюта"]];
  transactions.forEach(t => rows.push([t.date, t.title, t.type, t.category, t.amount, t.currency]));
  const csv = "\uFEFF" + rows.map(row => row.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "moneyweb-history.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function bindPage() {
  document.getElementById("quickAdd")?.addEventListener("click", () => {
    currentPage = "Операции";
    render();
  });

  document.getElementById("goOperations")?.addEventListener("click", () => {
    currentPage = "Операции";
    render();
  });

  document.getElementById("goStats")?.addEventListener("click", () => {
    currentPage = "Статистика";
    render();
  });

  document.getElementById("transactionForm")?.addEventListener("submit", saveTransaction);

  document.getElementById("type")?.addEventListener("change", updateCategories);
  updateCategories();

  document.querySelectorAll("[data-delete]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("Удалить эту операцию?")) return;
      await deleteDoc(doc(db, "users", currentUser.uid, "transactions", button.dataset.delete));
      await loadTransactions();
      render();
    };
  });

  document.getElementById("mainCurrency")?.addEventListener("change", async e => {
    currency = e.target.value;
    localStorage.setItem("moneyCurrency", currency);
    await setDoc(doc(db, "users", currentUser.uid), { currency }, { merge: true });
    render();
  });

  document.getElementById("themeToggle")?.addEventListener("click", () => {
    darkMode = !darkMode;
    localStorage.setItem("moneyTheme", darkMode ? "dark" : "light");
    applyTheme();
    render();
  });

  document.getElementById("exportCSV")?.addEventListener("click", downloadCSV);

  document.getElementById("deleteAccount")?.addEventListener("click", () => {
    alert("Для безопасного удаления аккаунта сначала потребуется повторная авторизация. Напиши нам, и мы добавим серверное удаление данных.");
  });
}

function updateCategories() {
  const type = document.getElementById("type")?.value;
  const select = document.getElementById("category");
  if (!select || !type) return;
  select.innerHTML = categories[type].map(c => `<option>${c}</option>`).join("");
}

function adminPanel() {
  if (!isAdmin) {
    return `
      <div class="card">
        <h2>Доступ запрещён</h2>
        <p>У тебя нет прав администратора.</p>
      </div>
    `;
  }

  return `
    <div class="page-header">
      <h1>Админ-панель</h1>
      <p class="muted">Управление и мониторинг MoneyWeb</p>
    </div>

    <div class="stats-grid">
      <div class="card">
        <h3>Статус доступа</h3>
        <h2 style="color:#159B59">ADMIN</h2>
        <p class="muted">Права подтверждены Firebase</p>
      </div>

      <div class="card">
        <h3>Текущий аккаунт</h3>
        <p>${escapeHTML(currentUser.email)}</p>
      </div>

      <div class="card">
        <h3>Пользователи</h3>
        <h2>—</h2>
        <p class="muted">Подключим безопасную статистику</p>
      </div>

      <div class="card">
        <h3>Системные события</h3>
        <h2>—</h2>
        <p class="muted">Подключим журнал событий</p>
      </div>
    </div>

    <div class="card">
      <h2>Безопасность</h2>
      <p>Доступ администратора подтверждается через Firebase Custom Claims.</p>
      <p class="muted">Личные финансовые данные пользователей не отображаются.</p>
    </div>
  `;
}

function render() {
  applyTheme();
  let content = "";
  if (currentPage === "Главная") content = dashboard();
  ...
  shell(content);
  bindPage();
}
onAuthStateChanged(auth, async user => {
  currentUser = user;
  isAdmin = false;

  if (!user) {
    showAuth();
    return;
  }

  try {
    // Проверяем настоящие админские права Firebase
    const token = await user.getIdTokenResult(true);
    isAdmin = token.claims.admin === true;

    await loadTransactions();
    render();

  } catch (err) {
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="card">
          <h2>Не удалось загрузить данные</h2>
          <p>${escapeHTML(err.message)}</p>
          <button class="primary-btn" id="retry">Повторить</button>
        </div>
      </div>
    `;
    document.getElementById("retry").onclick = () => location.reload();
  }
});
