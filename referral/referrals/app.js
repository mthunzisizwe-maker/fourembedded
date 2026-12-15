
const cfg = window.FOUR_CONFIG || {};
const url = cfg.SUPABASE_URL;
const key = cfg.SUPABASE_ANON_KEY;

const $ = id => document.getElementById(id);
const cash = n => "R" + Number(n || 0).toLocaleString("en-ZA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const day = d => d ? new Date(d).toLocaleDateString("en-ZA") : "—";

let sb, user, profile;
let customers = [], sales = [], recruiters = [];

const site = location.origin + location.pathname.replace(/referrals\/?$/, "");
const incomingRef = new URLSearchParams(location.search).get("ref");

if (incomingRef && /^[A-Za-z0-9_-]{3,40}$/.test(incomingRef)) {
  localStorage.setItem("four_referral_code", incomingRef);
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

const msg = (id, t, bad = false) => {
  const el = $(id);
  if (el) {
    el.textContent = t;
    el.className = bad ? "message bad" : "message";
  }
};

const stat = (name, val, sub = "") =>
  `<div class="stat"><small>${name}</small><b>${val}</b>${sub ? `<em>${sub}</em>` : ""}</div>`;

const referralLink = code => site + "?ref=" + encodeURIComponent(code || "");
const codeFor = () => "FOUR" + Math.random().toString(36).slice(2, 8).toUpperCase();

const isPaid = p => p.payment_status === "paid";
const earnsCommission = p =>
  isPaid(p) && ["payable", "paid"].includes(p.commission_status);

function paymentLabel(p) {
  return String(p.payment_status || "pending").toUpperCase();
}

function commissionLabel(p) {
  return String(p.commission_status || "pending").toUpperCase();
}

async function start() {
  $("year").textContent = new Date().getFullYear();

  if (!url || !key || url.includes("YOUR-PROJECT")) {
    msg("loginMsg", "Configure config.js with your Supabase project URL and public anon key.", true);
    return;
  }

  sb = window.supabase.createClient(url, key);

  const { data: { session } } = await sb.auth.getSession();

  if (session) await load(session.user);
  else showLogin();

  sb.auth.onAuthStateChange((_e, s) => {
    if (s) load(s.user);
    else showLogin();
  });
}

function showLogin() {
  $("login").hidden = false;
  $("app").hidden = true;
}

async function load(u) {
  user = u;

  const { data: p, error } = await sb.from("profiles")
    .select("*")
    .eq("id", u.id)
    .maybeSingle();

  if (error) {
    showLogin();
    msg("loginMsg", "Could not load your profile: " + error.message, true);
    return;
  }

  if (!p) {
    showLogin();
    msg("loginMsg", "Your login exists, but your FOUR profile has not been created. Contact the administrator.", true);
    return;
  }

  profile = p;

  $("login").hidden = true;
  $("app").hidden = false;
  $("welcome").textContent = "Welcome, " + (p.full_name || u.email);
  $("role").textContent = p.role.toUpperCase() + " ACCOUNT";
  $("accountBadge").textContent = p.is_active === false ? "SUSPENDED" : p.role.toUpperCase();

  $("admin").hidden = p.role !== "admin";
  $("recruiter").hidden = p.role !== "recruiter";
  $("customer").hidden = p.role !== "customer";

  if (p.role === "admin") await adminLoad();
  else if (p.role === "recruiter") await recruiterLoad();
  else customerLoad();
}

function customerLoad() {
  $("customerEmail").textContent = user.email || profile.email || "";
  $("customerJoined").textContent = "Member since " + day(profile.created_at);
}

async function recruiterLoad() {
  if (!profile.is_active) {
    $("recruiter").innerHTML =
      "<div class='panel'><h2>Recruiter account suspended</h2><p>Contact FOUR administration for assistance.</p></div>";
    return;
  }

  const { data: c, error } = await sb.from("profiles")
    .select("*")
    .eq("referred_by", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    msg("networkMsg", "Could not load your referrals: " + error.message, true);
    return;
  }

  customers = c || [];
  let p = [];

  if (customers.length) {
    const x = await sb.from("purchases")
      .select("*")
      .in("customer_id", customers.map(v => v.id))
      .order("created_at", { ascending: false });

    if (x.error) {
      msg("networkMsg", x.error.message, true);
      return;
    }

    p = x.data || [];
  }

  const paid = p.filter(isPaid);
  const earned = p.filter(earnsCommission);
  const amount = paid.reduce((a, x) => a + Number(x.amount_zar || 0), 0);
  const commission = earned.reduce((a, x) => a + Number(x.commission_zar || 0), 0);

  $("recruiterStats").innerHTML =
    stat("Invited clients", customers.length) +
    stat("Confirmed sales", paid.length) +
    stat("Sales value", cash(amount)) +
    stat("Commission earned", cash(commission), "Paid sales only");

  const my = referralLink(profile.referral_code);
  $("myLink").value = my;
  $("myCode").textContent = profile.referral_code || "Not assigned";

  $("promoText").value =
    "Hi! I’d like to invite you to FOUR — EMBEDDED. Create your customer account using my personal referral link: " + my;

  $("waShare").href = "https://wa.me/?text=" + encodeURIComponent($("promoText").value);

  $("myRows").innerHTML = customers.map(c => {
    const ps = p.filter(x => x.customer_id === c.id && isPaid(x));
    const total = ps.filter(earnsCommission)
      .reduce((a, x) => a + Number(x.commission_zar || 0), 0);

    return `<tr>
      <td>${esc(c.full_name || "Customer")}</td>
      <td>${day(c.created_at)}</td>
      <td>${ps.length}</td>
      <td>${cash(total)}</td>
    </tr>`;
  }).join("") || "<tr><td colspan='4'>No invited clients yet. Copy your link and start inviting.</td></tr>";

  $("commissionRows").innerHTML = p.map(x => {
    const c = customers.find(v => v.id === x.customer_id);

    return `<tr>
      <td>${day(x.paid_at || x.created_at)}</td>
      <td>${esc(c?.full_name || "Customer")}</td>
      <td>${cash(x.amount_zar)}</td>
      <td>${earnsCommission(x) ? cash(x.commission_zar) : "R0.00"}</td>
      <td>${esc(x.payment_reference || "—")}</td>
      <td>${paymentLabel(x)}</td>
      <td>${commissionLabel(x)}</td>
    </tr>`;
  }).join("") || "<tr><td colspan='7'>No sales recorded yet.</td></tr>";
}

async function adminLoad() {
  const [r, c, s] = await Promise.all([
    sb.from("profiles").select("*").eq("role", "recruiter").order("created_at", { ascending: false }),
    sb.from("profiles").select("*").in("role", ["customer", "recruiter"]).order("created_at", { ascending: false }),
    sb.from("purchases").select("*").order("created_at", { ascending: false })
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
  const payable = sales.filter(p => isPaid(p) && p.commission_status === "payable");
  const transferred = sales.filter(p => isPaid(p) && p.commission_status === "paid");

  const payableTotal = payable.reduce((a, x) => a + Number(x.commission_zar || 0), 0);
  const transferredTotal = transferred.reduce((a, x) => a + Number(x.commission_zar || 0), 0);

  $("adminStats").innerHTML =
    stat("Recruiters", recruiters.length) +
    stat("Customers", customers.filter(x => x.role === "customer").length) +
    stat("Paid sales", paidSales.length) +
    stat("Commission payable", cash(payableTotal)) +
    stat("Commission transferred", cash(transferredTotal));

  $("recruiterRows").innerHTML = recruiters.map(x => {
    const ps = sales.filter(p => p.recruiter_id === x.id && isPaid(p));
    const refs = customers.filter(c => c.referred_by === x.id).length;
    const total = ps.filter(earnsCommission)
      .reduce((a, p) => a + Number(p.commission_zar || 0), 0);

    return `<tr>
      <td>${esc(x.full_name)}<br>${esc(x.email)}</td>
      <td><a href="${referralLink(x.referral_code)}" target="_blank" rel="noopener">${esc(x.referral_code || "—")}</a></td>
      <td>${refs}</td>
      <td>${ps.length}</td>
      <td>${cash(total)}</td>
      <td class="${x.is_active ? "status" : "bad"}">${x.is_active ? "Active" : "Suspended"}</td>
      <td><button class="outline toggle" data-id="${x.id}" data-active="${x.is_active}">${x.is_active ? "Suspend" : "Activate"}</button></td>
    </tr>`;
  }).join("") || "<tr><td colspan='7'>No recruiters yet.</td></tr>";

  $("customerRows").innerHTML = customers.map(c => {
    const rec = recruiters.find(x => x.id === c.referred_by);

    return `<tr>
      <td>${esc(c.full_name)}</td>
      <td>${esc(c.email)}</td>
      <td>${esc(rec?.full_name || "—")}</td>
      <td>${day(c.created_at)}</td>
      <td>${esc(c.role)}</td>
    </tr>`;
  }).join("") || "<tr><td colspan='5'>No customers yet.</td></tr>";

  const eligible = customers.filter(c => c.role === "customer");

  $("promoteCustomer").innerHTML =
    '<option value="">Select customer to promote</option>' +
    eligible.map(c => `<option value="${c.id}">${esc(c.full_name || c.email)} — ${esc(c.email)}</option>`).join("");

  $("saleCustomer").innerHTML =
    '<option value="">Select referred customer</option>' +
    customers.filter(c => c.role === "customer" && c.referred_by)
      .map(c => `<option value="${c.id}">${esc(c.full_name || c.email)} — ${esc(c.email)}</option>`).join("");

  $("adminSalesRows").innerHTML = sales.map(x => {
    const c = customers.find(v => v.id === x.customer_id);
    const r = recruiters.find(v => v.id === x.recruiter_id);

    let actions = "";

    if (x.payment_status === "pending") {
      actions = `
        <button class="sale-action" data-action="confirm" data-id="${x.id}">Confirm payment</button>
        <button class="outline sale-action" data-action="cancel" data-id="${x.id}">Cancel</button>`;
    } else if (x.payment_status === "paid" && x.commission_status === "payable") {
      actions = `
        <button class="sale-action" data-action="commission" data-id="${x.id}">Mark commission paid</button>
        <button class="outline sale-action" data-action="refund" data-id="${x.id}">Refund sale</button>`;
    } else if (x.payment_status === "paid" && x.commission_status === "paid") {
      actions = `
        <span>Commission transferred</span>
        <button class="outline sale-action" data-action="refund" data-id="${x.id}">Refund sale</button>`;
    } else {
      actions = "—";
    }

    return `<tr>
      <td>${day(x.paid_at || x.created_at)}</td>
      <td>${esc(c?.full_name || "—")}</td>
      <td>${esc(r?.full_name || "—")}</td>
      <td>${esc(x.product_name || "—")}</td>
      <td>${cash(x.amount_zar)}</td>
      <td>${cash(x.commission_zar)}</td>
      <td>${paymentLabel(x)}</td>
      <td>${commissionLabel(x)}</td>
      <td>${esc(x.payment_reference || "—")}</td>
      <td>${esc(x.commission_payment_reference || "—")}</td>
      <td>${actions}</td>
    </tr>`;
  }).join("") || "<tr><td colspan='11'>No sales recorded yet.</td></tr>";

  const saleButton = $("saleForm").querySelector("button");
  if (saleButton) saleButton.textContent = "Record pending sale";
}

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

  msg("signupMsg", data.session
    ? "Account created. Loading your account…"
    : "Account created. Check your email to confirm your address.");
});

$("logout").onclick = () => sb.auth.signOut();

$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("myLink").value);
    msg("copyMsg", "Referral link copied. Share it with your clients.");
  } catch (e) {
    $("myLink").select();
    msg("copyMsg", "Select and copy your referral link.");
  }
};

$("share").onclick = () => {
  const u = "https://wa.me/?text=" + encodeURIComponent(
    "Join FOUR — EMBEDDED using my referral link: " + $("myLink").value
  );
  window.open(u, "_blank", "noopener");
};

$("copyPromo").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("promoText").value);
    msg("copyMsg", "Invitation message copied.");
  } catch (e) {
    $("promoText").select();
    msg("copyMsg", "Select and copy the invitation message.");
  }
};

$("createForm").addEventListener("submit", async e => {
  e.preventDefault();
  msg("createMsg", "Creating recruiter…");

  const { data: { session } } = await sb.auth.getSession();

  if (!session) {
    msg("createMsg", "Please sign in again.", true);
    return;
  }

  const res = await fetch(url + "/functions/v1/create-recruiter", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session.access_token,
      apikey: key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name: $("newName").value,
      email: $("newEmail").value,
      password: $("newPassword").value,
      commission_type: "percent",
      commission_value: 40
    })
  });

  const out = await res.json().catch(() => ({ error: "Unexpected response" }));

  if (!res.ok) {
    msg("createMsg", out.error || "Could not create recruiter.", true);
    return;
  }

  msg("createMsg", "Recruiter created. Referral code: " + out.referral_code);
  $("createForm").reset();
  await adminLoad();
});

$("promoteForm").addEventListener("submit", async e => {
  e.preventDefault();

  const id = $("promoteCustomer").value;

  if (!id) {
    msg("promoteMsg", "Select a customer first.", true);
    return;
  }

  msg("promoteMsg", "Activating recruiter account…");

  let updated = false;
  let lastError = null;

  for (let i = 0; i < 4; i++) {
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
      updated = true;
      break;
    }

    lastError = error;

    if (!String(error.message || "").toLowerCase().includes("duplicate")) break;
  }

  if (!updated) {
    msg("promoteMsg", lastError?.message || "Could not promote customer.", true);
    return;
  }

  msg("promoteMsg", "Customer promoted to recruiter with 40% commission.");
  $("promoteForm").reset();
  await adminLoad();
});

$("recruiterRows").addEventListener("click", async e => {
  const b = e.target.closest(".toggle");
  if (!b) return;

  const { error } = await sb.from("profiles")
    .update({ is_active: b.dataset.active !== "true" })
    .eq("id", b.dataset.id);

  if (error) alert(error.message);
  else await adminLoad();
});

// Record a new sale as PENDING. Payment must be confirmed separately.
$("saleForm").addEventListener("submit", async e => {
  e.preventDefault();

  const c = customers.find(x => x.id === $("saleCustomer").value);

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
    product_name: $("product").value,
    amount_zar: amount,
    payment_reference: $("reference").value || null,
    payment_status: "pending"
  });

  if (error) {
    msg("saleMsg", error.message, true);
    return;
  }

  msg("saleMsg", "Pending sale recorded. Confirm payment only after the money has arrived.");
  $("saleForm").reset();
  await adminLoad();
});

// Admin actions: confirm payment, cancel, record commission payout, or refund.
$("adminSalesRows").addEventListener("click", async e => {
  const b = e.target.closest(".sale-action");
  if (!b) return;

  const sale = sales.find(x => x.id === b.dataset.id);
  if (!sale) return;

  const action = b.dataset.action;
  let update = {};
  let question = "";

  if (action === "confirm") {
    question = "Have you independently verified that this customer's payment has arrived?";
    if (!confirm(question)) return;

    const ref = prompt("Enter the payment reference (or leave blank):");
    if (ref === null) return;

    update = {
      payment_status: "paid",
      payment_reference: ref.trim() || sale.payment_reference || null
    };
  }

  if (action === "cancel") {
    if (!confirm("Cancel this pending sale?")) return;
    update = { payment_status: "cancelled" };
  }

  if (action === "commission") {
    if (!confirm("Have you transferred this recruiter's commission?")) return;

    const ref = prompt("Enter the commission transfer reference:");
    if (ref === null || !ref.trim()) {
      alert("A transfer reference is required.");
      return;
    }

    update = {
      commission_status: "paid",
      commission_paid_at: new Date().toISOString(),
      commission_payment_reference: ref.trim()
    };
  }

  if (action === "refund") {
    if (!confirm("Confirm that this paid sale has been refunded? This will reverse its commission.")) return;
    update = { payment_status: "refunded" };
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

$("csv").onclick = () => {
  const rows = [
    ["Customer", "Email", "Referred by", "Joined", "Role"],
    ...customers.map(c => [c.full_name, c.email, c.referred_by, day(c.created_at), c.role])
  ];

  const csv = rows.map(r =>
    r.map(v => '"' + String(v || "").replace(/"/g, '""') + '"').join(",")
  ).join("\n");

  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "four-referrals.csv";
  a.click();
  URL.revokeObjectURL(a.href);
};

start();
