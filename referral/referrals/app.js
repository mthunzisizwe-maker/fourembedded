
/* =========================================================
   FOUR — EMBEDDED REFERRAL PORTAL
   Admin, recruiter and customer management
   ========================================================= */

// Browser settings. Use only a publishable key here.
const cfg = window.FOUR_CONFIG || {
  SUPABASE_URL: "https://pcxxzjtyejsmnuhsuhmj.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_pt4HHgp5_QdHCl06JGooDw_IMqj83uE"
};
const url = cfg.SUPABASE_URL;
const key = cfg.SUPABASE_ANON_KEY;

const $ = id => document.getElementById(id);

let sb;
let user;
let profile;
let customers = [];
let recruiters = [];
let sales = [];

const SITE_URL =
  new URL("./", window.location.href).href;

const referralLink = code =>
  SITE_URL + "?ref=" + encodeURIComponent(code || "");

const cash = value =>
  "R" + Number(value || 0).toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const day = value =>
  value ? new Date(value).toLocaleDateString("en-ZA") : "—";

const dateTime = value =>
  value ? new Date(value).toLocaleString("en-ZA") : "—";

const esc = value =>
  String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));

function msg(id, message, bad = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.className = bad ? "message bad" : "message";
}

function stat(name, value) {
  return `
    <div class="stat">
      <small>${esc(name)}</small>
      <b>${value}</b>
    </div>
  `;
}

function showLogin() {
  $("accountActions").hidden = true;
  $("password").value = "";
  $("customerInvite").hidden = true;
  $("login").hidden = false;
  $("app").hidden = true;
}

function showApplication() {
  $("accountActions").hidden = false;
  $("login").hidden = true;
  $("app").hidden = false;
}

function makeReferralCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "FOUR";

  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
}

async function getUniqueReferralCode() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = makeReferralCode();

    const { data, error } = await sb
      .from("profiles")
      .select("id")
      .eq("referral_code", code)
      .maybeSingle();

    if (error) throw error;
    if (!data) return code;
  }

  throw new Error("Could not generate a unique referral code. Please try again.");
}

/* =========================================================
   STARTUP AND LOGIN
   ========================================================= */

async function start() {
  $("year").textContent = new Date().getFullYear();

  let incomingRef = new URLSearchParams(location.search).get("ref");
  try { incomingRef ||= localStorage.getItem("four_referral_code"); } catch {}

  if (incomingRef && /^[A-Za-z0-9_-]{3,40}$/.test(incomingRef)) {
    try { localStorage.setItem("four_referral_code", incomingRef); } catch {}

    const referralInput = $("signupReferralCode");
    if (referralInput) {
      referralInput.value = incomingRef;
    }
  }

  if (!url || !key || url.includes("YOUR-PROJECT")) {
    msg(
      "loginMsg",
      "Your Supabase configuration is missing. Please check the settings at the top of app.js.",
      true
    );
    return;
  }

  if (!window.supabase) {
    msg("loginMsg", "Supabase could not load. Refresh the page.", true);
    return;
  }

  sb = window.supabase.createClient(url, key);

  const { data, error } = await sb.auth.getSession();

  if (error) {
    msg("loginMsg", error.message, true);
    return;
  }

  if (data.session) {
    await loadAccount(data.session.user);
  }

  sb.auth.onAuthStateChange((event, session) => {
    if (session) {
      setTimeout(() => loadAccount(session.user), 0);
    } else {
      user = null;
      profile = null;
      showLogin();
    }
  });
}

async function loadAccount(account) {
  user = account;

  const { data, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", account.id)
    .single();

  if (error || !data) {
    showLogin();
    msg(
      "loginMsg",
      error?.message || "Your profile could not be found. Contact administration.",
      true
    );
    return;
  }

  profile = data;
  if (profile.is_active === false) {
    showLogin();
    msg("loginMsg","Account suspended. Please contact FOUR.",true);
    await sb.auth.signOut();
    return;
  }

  showApplication();

  $("welcome").textContent =
    "Welcome, " + (profile.full_name || account.email);

  $("role").textContent = String(profile.role || "CUSTOMER").toUpperCase();
  $("accountBadge").textContent =
    String(profile.role || "MEMBER").toUpperCase();

  $("customer").hidden = profile.role !== "customer";
  $("recruiter").hidden = profile.role !== "recruiter";
  $("admin").hidden = profile.role !== "admin";

  if (profile.role === "admin") {
    await adminLoad();
    return;
  }

  if (profile.role === "recruiter") {
    await recruiterLoad();
    return;
  }

  if (profile.role === "customer") {
    $("customerInvite").hidden = !profile.referral_code;
    if (profile.referral_code) {
      const link = referralLink(profile.referral_code);
      $("customerCode").textContent = profile.referral_code;
      $("customerLink").value = link;
      $("customerShare").href = "https://wa.me/?text=" + encodeURIComponent("Join FOUR Embedded: " + link);
    }
    $("customerEmail").textContent = account.email || profile.email || "";
    $("customerJoined").textContent =
      "Member since: " + day(profile.created_at);

    if (profile.is_active === false) {
      $("customerJoined").textContent =
        "Your account is currently suspended. Please contact administration.";
    }
  }
}

/* =========================================================
   ADMIN DASHBOARD
   ========================================================= */

async function adminLoad() {
  msg("createMsg", "Loading administration data...");

  const results = await Promise.all([
    sb.from("profiles")
      .select("*")
      .eq("role", "recruiter")
      .order("created_at", { ascending: false }),

    sb.from("profiles")
      .select("*")
      .eq("role", "customer")
      .order("created_at", { ascending: false }),

    sb.from("purchases")
      .select("*")
      .order("created_at", { ascending: false })
  ]);

  const recruiterResult = results[0];
  const customerResult = results[1];
  const salesResult = results[2];

  const errors = [
    recruiterResult.error,
    customerResult.error,
    salesResult.error
  ].filter(Boolean);

  if (errors.length) {
    msg(
      "createMsg",
      errors.map(error => error.message).join(" | "),
      true
    );
    return;
  }

  recruiters = recruiterResult.data || [];
  customers = customerResult.data || [];
  sales = salesResult.data || [];

  renderAdminStats();
  renderRecruiters();
  renderCustomers();
  renderSaleOptions();
  renderSales();

  msg("createMsg", "");
}

function renderAdminStats() {
  const paidSales = sales.filter(
    sale => sale.payment_status === "paid"
  );

  const totalValue = paidSales.reduce(
    (sum, sale) => sum + Number(sale.amount_zar || 0),
    0
  );

  const totalCommission = paidSales.reduce(
    (sum, sale) => sum + Number(sale.commission_zar || 0),
    0
  );

  const pending = sales.filter(
    sale => sale.payment_status === "pending"
  ).length;

  $("adminStats").innerHTML =
    stat("Recruiters", recruiters.length) +
    stat("Customers", customers.length) +
    stat("Paid sales", paidSales.length) +
    stat("Sales value", cash(totalValue)) +
    stat("Commission generated", cash(totalCommission)) +
    stat("Pending payments", pending);
}

/* =========================================================
   RECRUITER MANAGEMENT
   ========================================================= */

function renderRecruiters() {
  $("recruiterRows").innerHTML = recruiters.map(recruiter => {
    const recruiterSales = sales.filter(
      sale => sale.recruiter_id === recruiter.id
    );

    const paidSales = recruiterSales.filter(
      sale => sale.payment_status === "paid"
    );

    const referredCustomers = customers.filter(
      customer => customer.referred_by === recruiter.id
    ).length;

    const commission = paidSales.reduce(
      (sum, sale) => sum + Number(sale.commission_zar || 0),
      0
    );

    const active = recruiter.is_active !== false;

    return `
      <tr>
        <td>
          <strong>${esc(recruiter.full_name)}</strong><br>
          ${esc(recruiter.email)}
        </td>

        <td>
          <a href="${esc(referralLink(recruiter.referral_code))}"
             target="_blank" rel="noopener">
            ${esc(recruiter.referral_code || "No code")}
          </a>
        </td>

        <td>${referredCustomers}</td>
        <td>${paidSales.length}</td>
        <td>${cash(commission)}</td>

        <td class="${active ? "status" : "bad"}">
          ${active ? "Active" : "Suspended"}
        </td>

        <td>
          <button
            type="button"
            class="outline recruiter-toggle"
            data-id="${esc(recruiter.id)}"
            data-active="${active}">
            ${active ? "Suspend" : "Activate"}
          </button>

          <button
            type="button"
            class="outline recruiter-edit"
            data-id="${esc(recruiter.id)}">
            Edit name
          </button>

          <button
            type="button"
            class="outline recruiter-demote"
            data-id="${esc(recruiter.id)}">
            Make customer
          </button>
        </td>
      </tr>
    `;
  }).join("") || `
    <tr><td colspan="7">No recruiters found.</td></tr>
  `;
}

/* =========================================================
   CUSTOMER MANAGEMENT
   ========================================================= */

function renderCustomers() {
  $("customerRows").innerHTML = customers.map(customer => {
    const recruiter = recruiters.find(
      item => item.id === customer.referred_by
    );

    const active = customer.is_active !== false;

    return `
      <tr>
        <td>${esc(customer.full_name || "Customer")}</td>

        <td>${esc(customer.email || "")}</td>

        <td>${esc(recruiter?.full_name || "Direct / Not recorded")}</td>

        <td>${day(customer.created_at)}</td>

        <td>
          <strong>${esc(customer.role)}</strong><br>

          <span class="${active ? "status" : "bad"}">
            ${active ? "Active" : "Suspended"}
          </span>

          <div class="button-row">
            <button
              type="button"
              class="outline customer-edit"
              data-id="${esc(customer.id)}">
              Edit name
            </button>

            <button
              type="button"
              class="outline customer-toggle"
              data-id="${esc(customer.id)}"
              data-active="${active}">
              ${active ? "Suspend" : "Activate"}
            </button>

            <button
              type="button"
              class="outline customer-promote"
              data-id="${esc(customer.id)}">
              Promote
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("") || `
    <tr><td colspan="5">No customer accounts found.</td></tr>
  `;
}

function renderSaleOptions() {
  const referredCustomers = customers.filter(
    customer => customer.referred_by
  );

  $("saleCustomer").innerHTML =
    '<option value="">Select referred customer</option>' +
    referredCustomers.map(customer => `
      <option value="${esc(customer.id)}">
        ${esc(customer.full_name || customer.email)}
        — ${esc(customer.email)}
      </option>
    `).join("");

  $("promoteCustomer").innerHTML =
    '<option value="">Select customer</option>' +
    customers.map(customer => `
      <option value="${esc(customer.id)}">
        ${esc(customer.full_name || customer.email)}
        — ${esc(customer.email)}
      </option>
    `).join("");
}

/* =========================================================
   SALES AND COMMISSION LEDGER
   ========================================================= */

function renderSales() {
  $("adminSalesRows").innerHTML = sales.map(sale => {
    const customer = customers.find(
      item => item.id === sale.customer_id
    );

    const recruiter = recruiters.find(
      item => item.id === sale.recruiter_id
    );

    const paymentStatus = sale.payment_status || "pending";
    const commissionStatus = sale.commission_status || "unpaid";

    let actions = "";

    if (paymentStatus === "pending") {
      actions = `
        <button
          type="button"
          class="sale-action"
          data-id="${esc(sale.id)}"
          data-action="confirm">
          Confirm payment
        </button>

        <button
          type="button"
          class="outline sale-action"
          data-id="${esc(sale.id)}"
          data-action="cancel">
          Cancel
        </button>
      `;
    }

    if (paymentStatus === "paid") {
      if (commissionStatus === "payable") {
        actions += `
          <button
            type="button"
            class="sale-action"
            data-id="${esc(sale.id)}"
            data-action="commission">
            Mark commission paid
          </button>
        `;
      }

      if (commissionStatus === "unpaid") {
        actions += `
          <span>Commission awaiting calculation</span>
        `;
      }

      actions += `
        <button
          type="button"
          class="outline sale-action"
          data-id="${esc(sale.id)}"
          data-action="refund">
          Refund sale
        </button>
      `;
    }

    if (
      paymentStatus === "cancelled" ||
      paymentStatus === "refunded"
    ) {
      actions = "No actions available";
    }

    return `
      <tr>
        <td>${dateTime(sale.created_at)}</td>
        <td>${esc(customer?.full_name || customer?.email || "Customer")}</td>
        <td>${esc(recruiter?.full_name || "—")}</td>
        <td>${esc(sale.product_name || "")}</td>
        <td>${cash(sale.amount_zar)}</td>
        <td>${cash(sale.commission_zar)}</td>
        <td>${esc(paymentStatus)}</td>
        <td>${esc(commissionStatus)}</td>
        <td>${esc(sale.payment_reference || "—")}</td>
        <td>${esc(sale.commission_transfer_reference || "—")}</td>
        <td>${actions}</td>
      </tr>
    `;
  }).join("") || `
    <tr><td colspan="11">No sales have been recorded.</td></tr>
  `;
}

/* =========================================================
   RECRUITER DASHBOARD
   ========================================================= */

async function recruiterLoad() {
  if (profile.is_active === false) {
    $("recruiterStats").textContent =
      "Your recruiter account is suspended. Contact administration.";
    return;
  }

  const { data, error } = await sb
    .from("profiles")
    .select("*")
    .eq("referred_by", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    msg("networkMsg", error.message, true);
    return;
  }

  customers = data || [];

  let recruiterSales = [];

  if (customers.length) {
    const result = await sb
      .from("purchases")
      .select("*")
      .eq("recruiter_id", user.id)
      .in("customer_id", customers.map(customer => customer.id));

    if (result.error) {
      msg("networkMsg", result.error.message, true);
      return;
    }

    recruiterSales = result.data || [];
  }

  const paidSales = recruiterSales.filter(
    sale => sale.payment_status === "paid"
  );

  const salesValue = paidSales.reduce(
    (sum, sale) => sum + Number(sale.amount_zar || 0),
    0
  );

  const commission = paidSales.reduce(
    (sum, sale) => sum + Number(sale.commission_zar || 0),
    0
  );

  $("recruiterStats").innerHTML =
    stat("Your customers", customers.length) +
    stat("Paid sales", paidSales.length) +
    stat("Sales value", cash(salesValue)) +
    stat("Commission generated", cash(commission));

  $("myCode").textContent = profile.referral_code || "No referral code";
  $("myLink").value = referralLink(profile.referral_code);

  const invitation =
    "Join FOUR — EMBEDDED using my referral link:\n" +
    referralLink(profile.referral_code) +
    "\n\nCreate your account today.";

  $("promoText").value = invitation;

  $("waShare").href =
    "https://wa.me/?text=" + encodeURIComponent(invitation);

  $("myRows").innerHTML = customers.map(customer => {
    const customerSales = paidSales.filter(
      sale => sale.customer_id === customer.id
    );

    const customerCommission = customerSales.reduce(
      (sum, sale) => sum + Number(sale.commission_zar || 0),
      0
    );

    return `
      <tr>
        <td>${esc(customer.full_name || "Customer")}</td>
        <td>${day(customer.created_at)}</td>
        <td>${customerSales.length}</td>
        <td>${cash(customerCommission)}</td>
      </tr>
    `;
  }).join("") || `
    <tr><td colspan="4">No referrals yet. Share your link.</td></tr>
  `;

  $("commissionRows").innerHTML = recruiterSales.map(sale => {
    const customer = customers.find(
      item => item.id === sale.customer_id
    );

    return `
      <tr>
        <td>${day(sale.created_at)}</td>
        <td>${esc(customer?.full_name || customer?.email || "Customer")}</td>
        <td>${cash(sale.amount_zar)}</td>
        <td>${cash(sale.commission_zar)}</td>
        <td>${esc(sale.payment_reference || "—")}</td>
        <td>${esc(sale.payment_status || "pending")}</td>
        <td>${esc(sale.commission_status || "unpaid")}</td>
      </tr>
    `;
  }).join("") || `
    <tr><td colspan="7">No sales history yet.</td></tr>
  `;
}

/* =========================================================
   CUSTOMER SIGNUP — UPDATED REFERRAL CODE HANDLING
   ========================================================= */

$("signupForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!sb) {
    msg("signupMsg", "The portal is still loading. Please try again.", true);
    return;
  }

  msg("signupMsg", "Creating your account...");

  const referralCode = $("signupReferralCode").value.trim() || null;

  if (
    referralCode &&
    !/^[A-Za-z0-9_-]{3,40}$/.test(referralCode)
  ) {
    msg("signupMsg", "Please enter a valid referral code.", true);
    return;
  }

  const { data, error } = await sb.auth.signUp({
    email: $("signupEmail").value.trim(),
    password: $("signupPassword").value,
    options: {
      data: {
        full_name: $("signupName").value.trim(),
        referral_code: referralCode
      },
      emailRedirectTo: SITE_URL
    }
  });

  if (error) {
    msg("signupMsg", error.message, true);
    return;
  }

  // Clear the old referral code only after successful signup.
  try { localStorage.removeItem("four_referral_code"); } catch {}

  $("signupForm").reset();

  msg(
    "signupMsg",
    data.session
      ? "Your account has been created successfully."
      : "Your account has been created. Please check your email to confirm your address."
  );
});

/* =========================================================
   LOGIN AND LOGOUT
   ========================================================= */

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!sb) {
    msg("loginMsg", "The portal is still loading. Please try again.", true);
    return;
  }

  msg("loginMsg", "Signing in...");

  const { error } = await sb.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    msg("loginMsg", error.message, true);
  }
});

$("logout").addEventListener("click", async () => {
  const { error } = await sb.auth.signOut();

  if (error) {
    alert(error.message);
  }
});

/* =========================================================
   CREATE RECRUITER ACCOUNT
   Uses the secure Supabase Edge Function.
   Never put the service-role key in this file.
   ========================================================= */

$("createForm").addEventListener("submit", async event => {
  event.preventDefault();

  msg("createMsg", "Creating recruiter account...");

  try {
    const { data } = await sb.auth.getSession();
    const session = data.session;

    if (!session) {
      msg("createMsg", "Please sign in again.", true);
      return;
    }

    const response = await fetch(
      url + "/functions/v1/create-recruiter",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + session.access_token,
          apikey: key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: $("newName").value.trim(),
          email: $("newEmail").value.trim(),
          password: $("newPassword").value,
          commission_type: "percent",
          commission_value: 40
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.error || result.message || "Could not create recruiter."
      );
    }

    $("createForm").reset();

    msg(
      "createMsg",
      "Recruiter created successfully. Referral code: " +
      (result.referral_code || "Created")
    );

    await adminLoad();

  } catch (error) {
    msg("createMsg", error.message, true);
  }
});

/* =========================================================
   PROMOTE CUSTOMER TO RECRUITER
   ========================================================= */

async function promoteCustomer(customerId) {
  const customer = customers.find(item => item.id === customerId);

  if (!customer) {
    alert("Customer not found.");
    return;
  }

  if (!confirm(
    "Promote " + (customer.full_name || customer.email) +
    " to recruiter with 40% commission?"
  )) {
    return;
  }

  try {
    const code = customer.referral_code || await getUniqueReferralCode();

    const { error } = await sb
      .from("profiles")
      .update({
        role: "recruiter",
        referral_code: code,
        commission_type: "percent",
        commission_value: 40,
        is_active: true
      })
      .eq("id", customerId);

    if (error) throw error;

    alert("Customer promoted successfully. Referral code: " + code);

    await adminLoad();

  } catch (error) {
    alert("Could not promote customer: " + error.message);
  }
}

$("promoteForm").addEventListener("submit", async event => {
  event.preventDefault();

  const customerId = $("promoteCustomer").value;

  if (!customerId) {
    msg("promoteMsg", "Please select a customer.", true);
    return;
  }

  msg("promoteMsg", "Promoting customer...");

  await promoteCustomer(customerId);

  msg("promoteMsg", "Promotion process completed.");
});

/* =========================================================
   CUSTOMER MANAGEMENT BUTTONS
   ========================================================= */

$("customerRows").addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;

  const customerId = button.dataset.id;
  const customer = customers.find(item => item.id === customerId);

  if (!customer) return;

  if (button.classList.contains("customer-edit")) {
    const newName = prompt(
      "Enter the customer's new full name:",
      customer.full_name || ""
    );

    if (newName === null || !newName.trim()) return;

    const { error } = await sb
      .from("profiles")
      .update({ full_name: newName.trim() })
      .eq("id", customerId);

    if (error) {
      alert("Could not update customer: " + error.message);
    } else {
      await adminLoad();
    }
  }

  if (button.classList.contains("customer-toggle")) {
    const currentlyActive = button.dataset.active === "true";

    const { error } = await sb
      .from("profiles")
      .update({ is_active: !currentlyActive })
      .eq("id", customerId);

    if (error) {
      alert("Could not change customer status: " + error.message);
    } else {
      await adminLoad();
    }
  }

  if (button.classList.contains("customer-promote")) {
    await promoteCustomer(customerId);
  }
});

/* =========================================================
   RECRUITER MANAGEMENT BUTTONS
   ========================================================= */

$("recruiterRows").addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;

  const recruiterId = button.dataset.id;
  const recruiter = recruiters.find(item => item.id === recruiterId);

  if (!recruiter) return;

  if (button.classList.contains("recruiter-toggle")) {
    const currentlyActive = button.dataset.active === "true";

    const { error } = await sb
      .from("profiles")
      .update({ is_active: !currentlyActive })
      .eq("id", recruiterId);

    if (error) {
      alert("Could not change recruiter status: " + error.message);
    } else {
      await adminLoad();
    }
  }

  if (button.classList.contains("recruiter-edit")) {
    const newName = prompt(
      "Enter the recruiter's new full name:",
      recruiter.full_name || ""
    );

    if (newName === null || !newName.trim()) return;

    const { error } = await sb
      .from("profiles")
      .update({ full_name: newName.trim() })
      .eq("id", recruiterId);

    if (error) {
      alert("Could not update recruiter: " + error.message);
    } else {
      await adminLoad();
    }
  }

  if (button.classList.contains("recruiter-demote")) {
    if (!confirm(
      "Change this recruiter back to a customer? Their existing sales records will remain."
    )) {
      return;
    }

    const { error } = await sb
      .from("profiles")
      .update({
        role: "customer",
        commission_type: null,
        commission_value: 0
      })
      .eq("id", recruiterId);

    if (error) {
      alert("Could not change recruiter role: " + error.message);
    } else {
      await adminLoad();
    }
  }
});

/* =========================================================
   RECORD A PENDING SALE
   ========================================================= */

$("saleForm").addEventListener("submit", async event => {
  event.preventDefault();

  msg("saleMsg", "Recording pending sale...");

  const customer = customers.find(
    item => item.id === $("saleCustomer").value
  );

  if (!customer || !customer.referred_by) {
    msg("saleMsg", "Please select a referred customer.", true);
    return;
  }

  const amount = Number($("amount").value);

  if (!Number.isFinite(amount) || amount <= 0) {
    msg("saleMsg", "Enter a valid sale amount.", true);
    return;
  }

  const { error } = await sb
    .from("purchases")
    .insert({
      customer_id: customer.id,
      recruiter_id: customer.referred_by,
      product_name: $("product").value.trim(),
      amount_zar: amount,
      payment_reference: $("reference").value.trim() || null,
      payment_status: "pending",
      commission_status: "unpaid"
    });

  if (error) {
    msg("saleMsg", error.message, true);
    return;
  }

  $("saleForm").reset();

  msg("saleMsg", "Pending sale recorded successfully.");

  await adminLoad();
});

/* =========================================================
   SALES AND COMMISSION ACTIONS
   ========================================================= */

$("adminSalesRows").addEventListener("click", async event => {
  const button = event.target.closest(".sale-action");
  if (!button) return;

  const saleId = button.dataset.id;
  const action = button.dataset.action;

  const sale = sales.find(item => item.id === saleId);

  if (!sale) return;

  try {
    let updates = {};

    if (action === "confirm") {
      if (!confirm("Confirm that the customer's payment has arrived?")) {
        return;
      }

      const reference = prompt(
        "Enter the payment reference (optional):",
        sale.payment_reference || ""
      );

      if (reference === null) return;

      updates = {
        payment_status: "paid",
        payment_reference: reference.trim() || null,
        payment_confirmed_at: new Date().toISOString()
      };
    }

    if (action === "cancel") {
      if (!confirm("Cancel this pending sale?")) return;

      updates = {
        payment_status: "cancelled",
        commission_status: "void"
      };
    }

    if (action === "commission") {
      const reference = prompt(
        "Enter the commission transfer reference:"
      );

      if (reference === null || !reference.trim()) {
        alert("A transfer reference is required.");
        return;
      }

      updates = {
        commission_status: "paid",
        commission_paid_at: new Date().toISOString(),
        commission_transfer_reference: reference.trim()
      };
    }

    if (action === "refund") {
      if (!confirm(
        "Mark this sale as refunded? Its commission will be voided."
      )) {
        return;
      }

      updates = {
        payment_status: "refunded",
        commission_status: "void"
      };
    }

    const { error } = await sb
      .from("purchases")
      .update(updates)
      .eq("id", saleId);

    if (error) throw error;

    await adminLoad();

  } catch (error) {
    alert("Action failed: " + error.message);
  }
});

/* =========================================================
   RECRUITER SHARE AND COPY BUTTONS
   ========================================================= */

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("myLink").value);
    $("copy").textContent = "Copied!";
    msg("copyMsg", "Referral link copied.");

    setTimeout(() => {
      $("copy").textContent = "Copy link";
    }, 1800);

  } catch (error) {
    msg("copyMsg", "Could not copy automatically. Please copy the link manually.", true);
  }
});

$("share").addEventListener("click", () => {
  const link = $("myLink").value;

  const message =
    "Join FOUR — EMBEDDED using my referral link:\n" + link;

  window.open(
    "https://wa.me/?text=" + encodeURIComponent(message),
    "_blank",
    "noopener"
  );
});

$("copyPromo").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("promoText").value);
    msg("copyMsg", "Invitation message copied.");
  } catch (error) {
    msg("copyMsg", "Could not copy invitation. Please copy it manually.", true);
  }
});

/* =========================================================
   EXPORT CUSTOMERS TO CSV
   ========================================================= */

$("csv").addEventListener("click", () => {
  const rows = [
    ["Customer", "Email", "Referred by", "Joined", "Status"],
    ...customers.map(customer => {
      const recruiter = recruiters.find(
        item => item.id === customer.referred_by
      );

      return [
        customer.full_name || "",
        customer.email || "",
        recruiter?.full_name || "",
        day(customer.created_at),
        customer.is_active === false ? "Suspended" : "Active"
      ];
    })
  ];

  const csv = rows.map(row =>
    row.map(value =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\n");

  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8;"
  });

  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = downloadUrl;
  anchor.download = "FOUR-EMBEDDED-customers.csv";
  anchor.click();

  URL.revokeObjectURL(downloadUrl);
});

/* =========================================================
   RUN
   ========================================================= */

$("customerCopy").addEventListener("click",async () => {
  try {
    await navigator.clipboard.writeText($("customerLink").value);
    msg("customerCopyMsg","Link copied.");
  } catch {
    $("customerLink").select();
    msg("customerCopyMsg","Select Copy on your device or press Ctrl+C.");
  }
});
start().catch(error => {
  console.error("FOUR Referral Portal:", error);
  msg("loginMsg", error.message || "The portal could not start.", true);
});
