
const cfg = window.FOUR_CONFIG || {};
const url = cfg.SUPABASE_URL;
const key = cfg.SUPABASE_ANON_KEY;

const $ = id => document.getElementById(id);

const cash = n => "R" + Number(n || 0).toLocaleString("en-ZA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const day = d => d ? new Date(d).toLocaleDateString("en-ZA") : "—";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

let sb, user, profile;
let customers = [];
let sales = [];
let recruiters = [];

const site = location.origin +
  location.pathname.replace(/referrals\/?$/, "");

const incomingRef = new URLSearchParams(location.search).get("ref");

if (incomingRef && /^[A-Za-z0-9_-]{3,40}$/.test(incomingRef)) {
  localStorage.setItem("four_referral_code", incomingRef);
}

const referralLink = code =>
  site + "?ref=" + encodeURIComponent(code || "");

const codeFor = () =>
  "FOUR" + Math.random().toString(36).slice(2, 10).toUpperCase();

const isPaid = p => p.payment_status === "paid";

const earnsCommission = p =>
  isPaid(p) &&
  ["payable", "paid"].includes(p.commission_status);

function paymentLabel(p) {
  return String(p.payment_status || "pending").toUpperCase();
}

function commissionLabel(p) {
  return String(p.commission_status || "unpaid").toUpperCase();
}

function msg(id, text, bad = false) {
  const el = $(id);
  if (!el) return;

  el.textContent = text;
  el.className = bad ? "message bad" : "message";
}

function stat(name, value, sub = "") {
  return `<div class="stat">
    <small>${esc(name)}</small>
    <b>${value}</b>
    ${sub ? `<em>${esc(sub)}</em>` : ""}
  </div>`;
}

function showLogin() {
  $("login").hidden = false;
  $("app").hidden = true;
}

async function start() {
  $("year").textContent = new Date().getFullYear();

  if (!url || !key || url.includes("YOUR-PROJECT")) {
    msg(
      "loginMsg",
      "Configure config.js with your Supabase project URL and public anon key.",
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
    await load(data.session.user);
  } else {
    showLogin();
  }

  sb.auth.onAuthStateChange((_event, session) => {
    if (session) {
      setTimeout(() => load(session.user), 0);
    } else {
      showLogin();
    }
  });
}

async function load(u) {
  user = u;

  const { data: p, error } = await sb
    .from("profiles")
    .select("*")
    .eq("id", u.id)
    .maybeSingle();

  if (error || !p) {
    showLogin();
    msg(
      "loginMsg",
      error
        ? "Could not load profile: " + error.message
        : "Your FOUR profile has not been created. Contact administration.",
      true
    );
    return;
  }

  profile = p;

  $("login").hidden = true;
  $("app").hidden = false;

  $("welcome").textContent =
    "Welcome, " + (p.full_name || u.email);

  $("role").textContent = p.role.toUpperCase() + " ACCOUNT";

  $("accountBadge").textContent =
    p.is_active === false ? "SUSPENDED" : p.role.toUpperCase();

  $("admin").hidden = p.role !== "admin";
  $("recruiter").hidden = p.role !== "recruiter";
  $("customer").hidden = p.role !== "customer";

  if (!p.is_active && p.role !== "admin") {
    $("recruiter").hidden = false;
    $("recruiter").innerHTML =
      "<div class='panel'><h2>Account suspended</h2><p>Contact FOUR administration.</p></div>";
    return;
  }

  if (p.role === "admin") {
    await adminLoad();
  } else if (p.role === "recruiter") {
    await recruiterLoad();
  } else {
    customerLoad();
  }
}

function customerLoad() {
  $("customerEmail").textContent =
    user.email || profile.email || "";

  $("customerJoined").textContent =
    "Member since " + day(profile.created_at);
}

// =====================================================
// RECRUITER DASHBOARD
// =====================================================

async function recruiterLoad() {
  const { data: c, error } = await sb
    .from("profiles")
    .select("*")
    .eq("referred_by", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    msg("networkMsg", error.message, true);
    return;
  }

  customers = c || [];

  let p = [];

  if (customers.length) {
    const result = await sb
      .from("purchases")
      .select("*")
      .in("customer_id", customers.map(v => v.id))
      .order("created_at", { ascending: false });

    if (result.error) {
      msg("networkMsg", result.error.message, true);
      return;
    }

    p = result.data || [];
  }

  const paid = p.filter(isPaid);
  const earned = p.filter(earnsCommission);

  const amount = paid.reduce(
    (a, x) => a + Number(x.amount_zar || 0), 0
  );

  const commission = earned.reduce(
    (a, x) => a + Number(x.commission_zar || 0), 0
  );

  const outstanding = earned
    .filter(x => x.commission_status === "payable")
    .reduce((a, x) => a + Number(x.commission_zar || 0), 0);

  $("recruiterStats").innerHTML =
    stat("Invited clients", customers.length) +
    stat("Confirmed sales", paid.length) +
    stat("Sales value", cash(amount)) +
    stat("Commission earned", cash(commission)) +
    stat("Awaiting payout", cash(outstanding));

  const my = referralLink(profile.referral_code);

  $("myLink").value = my;
  $("myCode").textContent = profile.referral_code || "Not assigned";

  $("promoText").value =
    "Hi! Join FOUR — EMBEDDED using my personal referral link: " + my;

  $("waShare").href =
    "https://wa.me/?text=" + encodeURIComponent($("promoText").value);

  $("myRows").innerHTML = customers.map(c => {
    const ps = p.filter(x =>
      x.customer_id === c.id && isPaid(x)
    );

    const total = ps.filter(earnsCommission).reduce(
      (a, x) => a + Number(x.commission_zar || 0), 0
    );

    return `<tr>
      <td>${esc(c.full_name || "Customer")}</td>
      <td>${day(c.created_at)}</td>
      <td>${ps.length}</td>
      <td>${cash(total)}</td>
    </tr>`;
  }).join("") ||
    "<tr><td colspan='4'>No invited clients yet.</td></tr>";

  $("commissionRows").innerHTML = p.map(x => {
    const c = customers.find(v => v.id === x.customer_id);

    return `<tr>
      <td>${day(x.payment_confirmed_at || x.created_at)}</td>
      <td>${esc(c?.full_name || "Customer")}</td>
      <td>${cash(x.amount_zar)}</td>
      <td>${earnsCommission(x) ? cash(x.commission_zar) : "R0.00"}</td>
      <td>${esc(x.payment_reference || "—")}</td>
      <td>${paymentLabel(x)}</td>
      <td>${commissionLabel(x)}</td>
    </tr>`;
  }).join("") ||
    "<tr><td colspan='7'>No sales recorded yet.</td></tr>";
}

// =====================================================
// ADMIN DASHBOARD
// =====================================================

async function adminLoad() {
  msg("createMsg", "Loading administration data…");

  const [r, c, s] = await Promise.all([
    sb.from("profiles")
      .select("*")
      .eq("role", "recruiter")
      .order("created_at", { ascending: false }),

    sb.from("profiles")
      .select("*")
      .in("role", ["customer", "recruiter"])
      .order("created_at", { ascending: false }),

    sb.from("purchases")
      .select("*")
      .order("created_at", { ascending: false })
  ]);

  const errors = [r.error, c.error, s.error].filter(Boolean);

  if (errors.length) {
    msg("createMsg", errors.map(x => x.message).join(" | "), true);
    return;
  }

  recruiters = r.data || [];
  customers = c.data || [];
  sales = s.data || [];

  const paidSales = sales.filter(isPaid);

  const payable = sales.filter(
    p => isPaid(p) && p.commission_status === "payable"
  );

  const transferred = sales.filter(
    p => isPaid(p) && p.commission_status === "paid"
  );

  const payableTotal = payable.reduce(
    (a, x) => a + Number(x.commission_zar || 0), 0
  );

  const transferredTotal = transferred.reduce(
    (a, x) => a + Number(x.commission_zar || 0), 0
  );

  $("adminStats").innerHTML =
    stat("Recruiters", recruiters.length) +
    stat("Customers", customers.filter(x => x.role === "customer").length) +
    stat("Paid sales", paidSales.length) +
    stat("Commission payable", cash(payableTotal)) +
    stat("Commission transferred", cash(transferredTotal));

  renderRecruiters();
  renderCustomers();
  renderSaleOptions();
  renderSales();
}

function renderRecruiters() {
  $("recruiterRows").innerHTML = recruiters.map(x => {
    const ps = sales.filter(
      p => p.recruiter_id === x.id && isPaid(p)
    );

    const refs = customers.filter(
      c => c.referred_by === x.id
    ).length;

    const total = ps.filter(earnsCommission).reduce(
      (a, p) => a + Number(p.commission_zar || 0), 0
    );

    return `<tr>
      <td>
        ${esc(x.full_name || "Recruiter")}<br>
        ${esc(x.email || "")}
      </td>

      <td>
        <a href="${esc(referralLink(x.referral_code))}"
           target="_blank" rel="noopener">
          ${esc(x.referral_code || "—")}
        </a>
      </td>

      <td>${refs}</td>
      <td>${ps.length}</td>
      <td>${cash(total)}</td>

      <td class="${x.is_active ? "status" : "bad"}">
        ${x.is_active ? "Active" : "Suspended"}
      </td>

      <td>
        <button class="outline recruiter-action"
          data-action="toggle"
          data-id="${x.id}"
          data-active="${x.is_active}">
          ${x.is_active ? "Suspend" : "Activate"}
        </button>

        <button class="outline recruiter-action"
          data-action="edit"
          data-id="${x.id}">
          Edit name
        </button>

        <button class="outline recruiter-action"
          data-action="demote"
          data-id="${x.id}">
          Demote
        </button>
      </td>
    </tr>`;
  }).join("") ||
    "<tr><td colspan='7'>No recruiters yet.</td></tr>";
}

function renderCustomers() {
  $("customerRows").innerHTML = customers.map(c => {
    const rec = recruiters.find(x => x.id === c.referred_by);

    return `<tr>
      <td>${esc(c.full_name || "Customer")}</td>
      <td>${esc(c.email || "")}</td>
      <td>${esc(rec?.full_name || "—")}</td>
      <td>${day(c.created_at)}</td>
      <td>${esc(c.role)}</td>
    </tr>`;
  }).join("") ||
    "<tr><td colspan='5'>No customers yet.</td></tr>";
}

function renderSaleOptions() {
  const eligible = customers.filter(
    c => c.role === "customer"
  );

  $("promoteCustomer").innerHTML =
    '<option value="">Select customer to promote</option>' +
    eligible.map(c =>
      `<option value="${c.id}">
        ${esc(c.full_name || c.email)} — ${esc(c.email)}
      </option>`
    ).join("");

  $("saleCustomer").innerHTML =
    '<option value="">Select referred customer</option>' +
    customers
      .filter(c => c.role === "customer" && c.referred_by)
      .map(c =>
        `<option value="${c.id}">
          ${esc(c.full_name || c.email)} — ${esc(c.email)}
        </option>`
      ).join("");
}

function renderSales() {
  $("adminSalesRows").innerHTML = sales.map(x => {
    const c = customers.find(v => v.id === x.customer_id);
    const r = recruiters.find(v => v.id === x.recruiter_id);

    let actions = "—";

    if (x.payment_status === "pending") {
      actions = `
        <button class="sale-action"
          data-action="confirm" data-id="${x.id}">
          Confirm payment
        </button>
        <button class="outline sale-action"
          data-action="cancel" data-id="${x.id}">
          Cancel
        </button>`;
    }

    if (x.payment_status === "paid" &&
        x.commission_status === "payable") {
      actions = `
        <button class="sale-action"
          data-action="commission" data-id="${x.id}">
          Mark commission paid
        </button>
        <button class="outline sale-action"
          data-action="refund" data-id="${x.id}">
          Refund sale
        </button>`;
    }

    if (x.payment_status === "paid" &&
        x.commission_status === "paid") {
      actions = `
        <span>Commission transferred</span>
        <p>Keep payout records for your accounts.</p>`;
    }

    return `<tr>
      <td>${day(x.payment_confirmed_at || x.created_at)}</td>
      <td>${esc(c?.full_name || "—")}</td>
      <td>${esc(r?.full_name || "—")}</td>
      <td>${esc(x.product_name || "—")}</td>
      <td>${cash(x.amount_zar)}</td>
      <td>${cash(x.commission_zar)}</td>
      <td>${paymentLabel(x)}</td>
      <td>${commissionLabel(x)}</td>
      <td>${esc(x.payment_reference || "—")}</td>
      <td>${esc(x.commission_transfer_reference || "—")}</td>
      <td>${actions}</td>
    </tr>`;
  }).join("") ||
    "<tr><td colspan='11'>No sales recorded yet.</td></tr>";

  const saleButton = $("saleForm").querySelector("button");
  if (saleButton) saleButton.textContent = "Record pending sale";
}

// =====================================================
// LOGIN AND REGISTRATION
// =====================================================

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  msg("loginMsg", "Signing in…");

  const { error } = await sb.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) msg("loginMsg", error.message, true);
});

$("signupForm").addEventListener("submit", async e => {
  e.preventDefault();
  msg("signupMsg", "Creating account…");

  const ref = localStorage.getItem("four_referral_code") || null;

  const { data, error } = await sb.auth.signUp({
    email: $("signupEmail").value.trim(),
    password: $("signupPassword").value,
    options: {
      data: {
        full_name: $("signupName").value.trim(),
        referral_code: ref
      },
      emailRedirectTo: location.origin + location.pathname
    }
  });

  if (error) {
    msg("signupMsg", error.message, true);
    return;
  }

  msg(
    "signupMsg",
    data.session
      ? "Account created. Loading your account…"
      : "Account created. Check your email to confirm your address."
  );
});

$("logout").onclick = () => sb.auth.signOut();

// =====================================================
// RECRUITER SHARING
// =====================================================

$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("myLink").value);
    msg("copyMsg", "Referral link copied.");
  } catch {
    $("myLink").select();
    msg("copyMsg", "Select and copy your referral link.");
  }
};

$("share").onclick = () => {
  const u = "https://wa.me/?text=" + encodeURIComponent(
    "Join FOUR — EMBEDDED using my referral link: " +
    $("myLink").value
  );

  window.open(u, "_blank", "noopener");
};

$("copyPromo").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("promoText").value);
    msg("copyMsg", "Invitation message copied.");
  } catch {
    $("promoText").select();
    msg("copyMsg", "Select and copy the invitation message.");
  }
};

// =====================================================
// CREATE RECRUITER
// Uses the secure Supabase Edge Function.
// Never place the service-role key in this file.
// =====================================================

$("createForm").addEventListener("submit", async e => {
  e.preventDefault();

  msg("createMsg", "Creating recruiter…");

  const { data: { session } } = await sb.auth.getSession();

  if (!session) {
    msg("createMsg", "Please sign in again.", true);
    return;
  }

  try {
    const res = await fetch(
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

    const out = await res.json().catch(
      () => ({ error: "Unexpected server response." })
    );

    if (!res.ok) {
      msg("createMsg", out.error || "Could not create recruiter.", true);
      return;
    }

    msg(
      "createMsg",
      "Recruiter created. Referral code: " + out.referral_code
    );

    $("createForm").reset();
    await adminLoad();

  } catch (err) {
    msg("createMsg", err.message, true);
  }
});

// =====================================================
// PROMOTE CUSTOMER TO RECRUITER
// =====================================================

$("promoteForm").addEventListener("submit", async e => {
  e.preventDefault();

  const id = $("promoteCustomer").value;

  if (!id) {
    msg("promoteMsg", "Select a customer first.", true);
    return;
  }

  if (!confirm("Promote this customer to a recruiter with 40% commission?")) {
    return;
  }

  msg("promoteMsg", "Promoting customer…");

  let success = false;
  let lastError = null;

  for (let i = 0; i < 5; i++) {
    const code = codeFor();

    const { error } = await sb.from("profiles")
      .update({
        role: "recruiter",
        referral_code: code,
        commission_type: "percent",
        commission_value: 40,
        is_active: true
      })
      .eq("id", id)
      .eq("role", "customer");

    if (!error) {
      success = true;
      break;
    }

    lastError = error;

    if (!String(error.message).toLowerCase().includes("duplicate")) {
      break;
    }
  }

  if (!success) {
    msg("promoteMsg", lastError?.message || "Promotion failed.", true);
    return;
  }

  msg("promoteMsg", "Customer promoted to recruiter with 40% commission.");

  $("promoteForm").reset();
  await adminLoad();
});

// =====================================================
// RECRUITER MANAGEMENT
// =====================================================

$("recruiterRows").addEventListener("click", async e => {
  const b = e.target.closest(".recruiter-action");
  if (!b) return;

  const recruiter = recruiters.find(x => x.id === b.dataset.id);
  if (!recruiter) return;

  const action = b.dataset.action;

  if (action === "toggle") {
    const active = b.dataset.active === "true";

    if (!confirm(
      active
        ? "Suspend this recruiter?"
        : "Activate this recruiter?"
    )) return;

    const { error } = await sb.from("profiles")
      .update({ is_active: !active })
      .eq("id", recruiter.id)
      .eq("role", "recruiter");

    if (error) {
      alert("Could not update recruiter: " + error.message);
      return;
    }

    await adminLoad();
  }

  if (action === "edit") {
    const name = prompt(
      "Edit recruiter name:",
      recruiter.full_name || ""
    );

    if (name === null) return;

    if (!name.trim()) {
      alert("Name cannot be empty.");
      return;
    }

    const { error } = await sb.from("profiles")
      .update({ full_name: name.trim() })
      .eq("id", recruiter.id)
      .eq("role", "recruiter");

    if (error) {
      alert("Could not edit recruiter: " + error.message);
      return;
    }

    alert("Recruiter name updated.");
    await adminLoad();
  }

  if (action === "demote") {
    if (!confirm(
      "Demote this recruiter to a customer? Their previous sales and referral history will remain recorded."
    )) return;

    const { error } = await sb.from("profiles")
      .update({
        role: "customer",
        referral_code: null,
        commission_type: "none",
        commission_value: 0,
        is_active: true
      })
      .eq("id", recruiter.id)
      .eq("role", "recruiter");

    if (error) {
      alert("Could not demote recruiter: " + error.message);
      return;
    }

    alert("Recruiter demoted to customer.");
    await adminLoad();
  }
});

// =====================================================
// RECORD PENDING SALE
// =====================================================

$("saleForm").addEventListener("submit", async e => {
  e.preventDefault();

  const c = customers.find(
    x => x.id === $("saleCustomer").value
  );

  if (!c || !c.referred_by) {
    msg("saleMsg", "Choose a customer linked to a recruiter.", true);
    return;
  }

  const amount = Number($("amount").value);

  if (!Number.isFinite(amount) || amount <= 0) {
    msg("saleMsg", "Enter a valid sale amount.", true);
    return;
  }

  const { error } = await sb.from("purchases").insert({
    customer_id: c.id,
    recruiter_id: c.referred_by,
    product_name: $("product").value.trim(),
    amount_zar: amount,
    payment_reference: $("reference").value.trim() || null,
    payment_status: "pending"
  });

  if (error) {
    msg("saleMsg", error.message, true);
    return;
  }

  msg(
    "saleMsg",
    "Pending sale recorded. Confirm payment only after the money has arrived."
  );

  $("saleForm").reset();
  await adminLoad();
});

// =====================================================
// SALES AND COMMISSION ACTIONS
// =====================================================

$("adminSalesRows").addEventListener("click", async e => {
  const b = e.target.closest(".sale-action");
  if (!b) return;

  const sale = sales.find(x => x.id === b.dataset.id);
  if (!sale) return;

  const action = b.dataset.action;
  let update = {};

  if (action === "confirm") {
    if (!confirm(
      "Have you independently verified that the customer's payment has arrived?"
    )) return;

    const ref = prompt(
      "Enter the payment reference, or leave blank:"
    );

    if (ref === null) return;

    update = {
      payment_status: "paid",
      payment_reference:
        ref.trim() || sale.payment_reference || null,
      payment_confirmed_at: new Date().toISOString()
    };
  }

  if (action === "cancel") {
    if (!confirm("Cancel this pending sale?")) return;

    update = {
      payment_status: "cancelled"
    };
  }

  if (action === "commission") {
    if (!confirm(
      "Have you actually transferred this recruiter's commission?"
    )) return;

    const ref = prompt("Enter the commission transfer reference:");

    if (ref === null || !ref.trim()) {
      alert("A transfer reference is required.");
      return;
    }

    update = {
      commission_status: "paid",
      commission_paid_at: new Date().toISOString(),
      commission_transfer_reference: ref.trim()
    };
  }

  if (action === "refund") {
    if (!confirm(
      "Confirm that this paid sale has been refunded? Its unpaid commission will be reversed."
    )) return;

    update = {
      payment_status: "refunded"
    };
  }

  if (!Object.keys(update).length) return;

  b.disabled = true;

  const { error } = await sb.from("purchases")
    .update(update)
    .eq("id", sale.id);

  if (error) {
    alert("Update failed: " + error.message);
    b.disabled = false;
    return;
  }

  alert("Sale record updated successfully.");
  await adminLoad();
});

// =====================================================
// CUSTOMER CSV EXPORT
// =====================================================

$("csv").onclick = () => {
  const rows = [
    ["Customer", "Email", "Referred by", "Joined", "Role"],
    ...customers.map(c => {
      const rec = recruiters.find(x => x.id === c.referred_by);

      return [
        c.full_name,
        c.email,
        rec?.full_name || "",
        day(c.created_at),
        c.role
      ];
    })
  ];

  const content = rows.map(r =>
    r.map(v =>
      '"' + String(v ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\n");

  const blob = new Blob(
    ["\uFEFF" + content],
    { type: "text/csv;charset=utf-8;" }
  );

  const a = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);

  a.href = objectUrl;
  a.download = "four-referrals.csv";
  a.click();

  URL.revokeObjectURL(objectUrl);
};

// START
start();
