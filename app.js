const API = (window.SERVICEPILOT_API_URL || `${location.protocol}//${location.hostname}:8080/api`).replace(/\/$/, "");
const USER_KEY = "servicepilot_user";
const RECENT_BOOKING_KEY = "servicepilot_recent_booking";
const locationWatchers = new Map();
const locationUpdateTimes = new Map();
const services = [
  { name: "Electrical", icon: "⚡", price: "₹299", description: "Switches, wiring, fans and lighting repairs." },
  { name: "Plumbing", icon: "🔧", price: "₹249", description: "Leaks, taps, pipes and bathroom fittings." },
  { name: "Home Cleaning", icon: "🧹", price: "₹499", description: "Deep cleaning for kitchens, bathrooms and homes." },
  { name: "AC Repair", icon: "❄", price: "₹399", description: "Servicing, filter cleaning and cooling problems." },
  { name: "Painting", icon: "🎨", price: "₹499", description: "Interior painting, touch-ups and wall care." },
  { name: "Appliance Repair", icon: "🛠", price: "₹349", description: "Repair support for refrigerators and appliances." }
];

const $ = (id) => document.getElementById(id);
const currentUser = () => JSON.parse(localStorage.getItem(USER_KEY) || "null");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));

function serviceIcon(name) {
  return services.find((service) => service.name === name)?.icon || "⌂";
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function hasLocation(booking) {
  return booking.latitude != null && booking.longitude != null;
}

function mapEmbed(latitude, longitude, title) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const delta = 0.008;
  return `<iframe title="${escapeHtml(title)}" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${lng - delta}%2C${lat - delta}%2C${lng + delta}%2C${lat + delta}&layer=mapnik&marker=${lat}%2C${lng}"></iframe>`;
}

function directionsUrl(booking) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${booking.providerLatitude}%2C${booking.providerLongitude}%3B${booking.latitude}%2C${booking.longitude}`;
}

function setupLocation() {
  const button = $("useLocation");
  if (!button) return;
  button.addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location is not supported by this browser");
    button.disabled = true;
    button.textContent = "Locating...";
    navigator.geolocation.getCurrentPosition((position) => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      $("bookingLatitude").value = lat;
      $("bookingLongitude").value = lng;
      $("mapPreview").innerHTML = `<iframe title="Selected service location" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.01}%2C${lat - 0.01}%2C${lng + 0.01}%2C${lat + 0.01}&layer=mapnik&marker=${lat}%2C${lng}"></iframe><div class="map-pin">⌖</div>`;
      button.disabled = false;
      button.textContent = "✓ Location added";
      toast("Your location was added");
    }, () => {
      button.disabled = false;
      button.textContent = "⌖ Use my location";
      toast("Unable to access location. Please allow location permission.");
    }, { enableHighAccuracy: true, timeout: 10000 });
  });
}

function showProfileEditor() {
  const user = currentUser();
  if (!user) return toast("Please login to edit your profile");
  let modal = $("profileEditor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "profileEditor";
    modal.className = "profile-editor";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <form class="profile-editor-card" id="profileEditorForm">
      <button type="button" class="profile-editor-close" id="closeProfileEditor" aria-label="Close">×</button>
      <span class="eyebrow">Your profile</span>
      <h2>Edit personal details</h2>
      <label class="profile-photo-picker">
        <span class="profile-preview ${user.avatar ? "has-photo" : ""}" id="profilePreview">${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="Profile preview">` : escapeHtml(user.name.charAt(0).toUpperCase())}</span>
        <span><strong>Change photo</strong><small>JPG or PNG, under 3 MB</small></span>
        <input type="file" id="profilePhoto" accept="image/jpeg,image/png,image/webp">
      </label>
      <label>Full name<input id="profileEditName" maxlength="80" required value="${escapeHtml(user.name)}"></label>
      <label>Phone number<input id="profileEditPhone" maxlength="20" value="${escapeHtml(user.phone || "")}" placeholder="+91 98765 43210"></label>
      <button type="submit" class="button button-primary full-button" id="saveProfile">Save changes <span>→</span></button>
    </form>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeProfileEditor").addEventListener("click", () => modal.classList.remove("show"));
  let avatar = user.avatar || null;
  $("profilePhoto").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return toast("Please choose a JPG, PNG or WebP image");
    if (file.size > 3 * 1024 * 1024) return toast("Image must be smaller than 3 MB");
    const reader = new FileReader();
    reader.onload = () => {
      avatar = reader.result;
      $("profilePreview").classList.add("has-photo");
      $("profilePreview").innerHTML = `<img src="${escapeHtml(avatar)}" alt="Profile preview">`;
    };
    reader.readAsDataURL(file);
  });
  $("profileEditorForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("saveProfile");
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      const updated = await api(`/auth/${user.id}/profile`, {
        method: "PATCH",
        body: JSON.stringify({
          name: $("profileEditName").value.trim(),
          phone: $("profileEditPhone").value.trim(),
          avatar
        })
      });
      localStorage.setItem(USER_KEY, JSON.stringify(updated));
      modal.classList.remove("show");
      updateNavbar();
      renderDashboard();
      toast("Profile updated successfully");
    } catch (error) {
      showInlineError(event.target, error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = "Save changes <span>→</span>";
    }
  });
}

function toast(message) {
  const element = $("toast");
  element.textContent = message;
  element.dataset.type = "success";
  element.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => element.classList.remove("show"), 3200);
}

function showInlineError(form, message) {
  let error = form.querySelector(".form-error");
  if (!error) {
    error = document.createElement("div");
    error.className = "form-error";
    form.insertBefore(error, form.querySelector(".full-button") || null);
  }
  error.textContent = message;
  error.classList.add("show");
  form.classList.add("shake");
  setTimeout(() => form.classList.remove("shake"), 420);
}

function setSubmitLoading(form, loading, text) {
  const button = form.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = loading;
  button.classList.toggle("is-loading", loading);
  button.innerHTML = loading ? `<span class="button-spinner"></span>${text}` : `${text} <span>→</span>`;
}

function showAuthSuccess(user) {
  let modal = $("authSuccess");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "authSuccess";
    modal.className = "auth-success";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="auth-success-card">
      <div class="success-ring"><span>✓</span></div>
      <span class="eyebrow">Account ready</span>
      <h2>Welcome, ${escapeHtml(user.name.split(" ")[0])}!</h2>
      <p>Your ServicePilot account has been created.</p>
      <button type="button" class="button button-primary full-button" id="continueDashboard">Open dashboard <span>→</span></button>
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("continueDashboard").addEventListener("click", () => {
    modal.classList.remove("show");
    setTimeout(() => modal.remove(), 250);
    location.hash = "#dashboard";
  });
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
  } catch {
    throw new Error("Cannot connect to the backend. Start it and check that this frontend origin is allowed by backend CORS.");
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const message = typeof data === "string"
      ? data
      : data?.detail || data?.message || data?.title || "Something went wrong";
    throw new Error(message);
  }
  return data;
}

function renderServices() {
  $("serviceGrid").innerHTML = services.map((service) => `
    <article class="service-card">
      <div class="service-icon">${service.icon}</div>
      <h3>${service.name}</h3>
      <p>${service.description}</p>
      <footer><strong>From ${service.price}</strong><button type="button" class="book-service" data-service="${service.name}">Book now →</button></footer>
    </article>
  `).join("");
  $("bookingService").insertAdjacentHTML("beforeend", services.map((service) => `<option value="${service.name}">${service.name}</option>`).join(""));
  document.querySelectorAll(".book-service").forEach((button) => button.addEventListener("click", () => {
    $("bookingService").value = button.dataset.service;
    location.hash = "#booking";
  }));
}

function navigate() {
  const page = location.hash.replace("#", "") || "home";
  document.querySelectorAll(".page").forEach((section) => section.classList.toggle("active", section.id === page));
  document.querySelectorAll(".topbar nav a").forEach((link) => link.classList.toggle("active", link.dataset.page === page));
  $("navbarMenu").classList.remove("show");
  if (page === "dashboard") renderDashboard();
  if (page === "booking") setDefaultBooking();
  updateNavbar();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateNavbar() {
  const user = currentUser();
  if (user) {
    $("navActions").innerHTML = `<span class="welcome">Hi, ${escapeHtml(user.name.split(" ")[0])}</span><button class="button button-primary" id="navLogout" style="height:40px">Logout</button>`;
    $("navLogout").addEventListener("click", logout);
  } else {
    $("navActions").innerHTML = `<a class="button-outline" href="#login">Login</a><a class="button button-primary" href="#signup" style="height:40px">Sign up</a>`;
  }
}

function setDefaultBooking() {
  const user = currentUser();
  if (user) $("bookingName").value = user.name;
  const today = new Date();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split("T")[0];
  $("bookingDate").min = local;
}

async function submitSignup(event) {
  event.preventDefault();
  const form = event.target;
  const password = $("signupPassword").value;
  if (password !== $("confirmPassword").value) return showInlineError(form, "Passwords do not match.");
  if (password.length < 6) return showInlineError(form, "Password must contain at least 6 characters.");
  setSubmitLoading(form, true, "Creating account...");
  try {
    const user = await api("/auth/signup", { method: "POST", body: JSON.stringify({
      name: $("signupName").value.trim(), email: $("signupEmail").value.trim(), password: $("signupPassword").value
    }) });
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    form.reset();
    updateNavbar();
    showAuthSuccess(user);
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Create account");
  }
}

async function submitLogin(event) {
  event.preventDefault();
  const form = event.target;
  setSubmitLoading(form, true, "Signing in...");
  try {
    const user = await api("/auth/login", { method: "POST", body: JSON.stringify({
      email: $("loginEmail").value.trim(), password: $("loginPassword").value
    }) });
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    form.reset();
    updateNavbar();
    toast("Welcome back");
    location.hash = "#dashboard";
  } catch (error) {
    showInlineError(form, error.message);
  } finally {
    setSubmitLoading(form, false, "Sign in");
  }
}

async function logout() {
  let logoutError = null;
  try { await api("/auth/logout", { method: "POST" }); }
  catch (error) { logoutError = error; }
  localStorage.removeItem(USER_KEY);
  updateNavbar();
  if (logoutError) toast(`Signed out on this device. ${logoutError.message}`);
  else toast("You have been logged out");
  location.hash = "#login";
}

async function submitBooking(event) {
  event.preventDefault();
  const user = currentUser();
  if (!user) {
    toast("Please login before booking");
    location.hash = "#login";
    return;
  }
  const form = event.target;
  setSubmitLoading(form, true, "Confirming booking...");
  try {
    const booking = await api("/bookings", { method: "POST", body: JSON.stringify({
      customerName: $("bookingName").value.trim(),
      email: user.email,
      phone: $("bookingPhone").value.trim(),
      service: $("bookingService").value,
      date: $("bookingDate").value,
      timeSlot: $("bookingTime").value,
      address: $("bookingAddress").value.trim(),
      description: $("bookingDescription").value.trim(),
      latitude: $("bookingLatitude").value ? Number($("bookingLatitude").value) : null,
      longitude: $("bookingLongitude").value ? Number($("bookingLongitude").value) : null,
    }) });
    localStorage.setItem(RECENT_BOOKING_KEY, JSON.stringify(booking));
    form.reset();
    showBookingSuccess(booking);
  } catch (error) { showInlineError(form, error.message); }
  finally { setSubmitLoading(form, false, "Confirm booking"); }
}

function showBookingSuccess(booking) {
  let modal = $("bookingSuccess");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "bookingSuccess";
    modal.className = "booking-success";
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="success-card" role="dialog" aria-modal="true" aria-label="Booking confirmed">
      <div class="success-ring"><span>✓</span></div>
      <span class="eyebrow">Booking confirmed</span>
      <h2>Your service is booked!</h2>
      <p>We have received your request and will keep you updated.</p>
      <div class="success-details">
        <div><small>Service</small><strong>${escapeHtml(booking.service)}</strong></div>
        <div><small>Booking ID</small><strong>SP-${String(booking.id).padStart(5, "0")}</strong></div>
        <div><small>Date & time</small><strong>${escapeHtml(booking.date)} · ${escapeHtml(booking.timeSlot)}</strong></div>
      </div>
      <button class="button button-primary full-button" type="button" id="viewMyBookings">View my bookings <span>→</span></button>
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("viewMyBookings").addEventListener("click", () => {
    modal.classList.remove("show");
    setTimeout(() => modal.remove(), 260);
    location.hash = "#dashboard";
  });
}

async function renderDashboard() {
  const user = currentUser();
  if (!user) {
    $("profileName").textContent = "Guest";
    $("profileEmail").textContent = "Please sign in";
    $("editProfile").hidden = true;
    $("dashboardLogout").hidden = true;
    $("userMetrics").hidden = true;
    $("completedHistory").hidden = true;
    $("bookingList").innerHTML = `<div class="empty-state"><div class="empty-icon">⌂</div><h3>Your dashboard is ready</h3><p>Sign in to view booking details, track service progress and manage your profile.</p><a class="button button-primary" href="#login">Sign in <span>→</span></a> <a class="button button-ghost" href="#signup">Create account</a></div>`;
    $("adminLink").hidden = true;
    return;
  }
  $("editProfile").hidden = false;
  $("dashboardLogout").hidden = false;
  $("userMetrics").hidden = false;
  $("profileAvatar").classList.toggle("has-photo", Boolean(user.avatar));
  if (user.avatar) $("profileAvatar").innerHTML = `<img src="${escapeHtml(user.avatar)}" alt="${escapeHtml(user.name)}">`;
  else $("profileAvatar").textContent = user.name.charAt(0).toUpperCase();
  $("profileName").textContent = user.name;
  $("profileEmail").textContent = user.email;
  $("adminLink").hidden = user.role !== "ADMIN";

  if (user.role === "ADMIN") $("adminLink").hidden = false;
  let recent = null;
  try {
    recent = JSON.parse(localStorage.getItem(RECENT_BOOKING_KEY) || "null");
    let bookings = await api(`/bookings/user/${user.id}`);
    if (recent && recent.userId === user.id && !bookings.some((booking) => booking.id === recent.id)) {
      bookings = [recent, ...bookings];
    }
    $("totalBookings").textContent = bookings.length;
    $("pendingBookings").textContent = bookings.filter((b) => b.status === "PENDING").length;
    $("completedBookings").textContent = bookings.filter((b) => b.status === "COMPLETED").length;
    const completed = bookings.filter((b) => b.status === "COMPLETED");
    const history = $("completedHistory");
    if (completed.length) {
      history.hidden = false;
      $("completedCountBadge").textContent = `${completed.length} ${completed.length === 1 ? "service" : "services"}`;
      $("completedList").innerHTML = completed.map((booking) => `
        <article class="completed-item">
          <div class="completed-icon">${serviceIcon(booking.service)}</div>
          <div><h4>${escapeHtml(booking.service)}</h4><p>SP-${String(booking.id).padStart(5, "0")} · ${escapeHtml(booking.address)}</p></div>
          <div class="completed-time"><small>Completed</small><strong>${booking.completedAt ? formatDateTime(booking.completedAt) : "Completed"}</strong></div>
        </article>
      `).join("");
    } else {
      history.hidden = true;
    }
    $("bookingList").innerHTML = bookings.length ? bookings.map((booking) => `
      <article class="booking-item">
        <div class="booking-main">
          <div class="booking-icon">${serviceIcon(booking.service)}</div>
          <div><h3>${escapeHtml(booking.service)}</h3><p>Booking ID: <b>SP-${String(booking.id).padStart(5, "0")}</b></p></div>
        </div>
        <div class="booking-details">
          <div><small>Date</small><strong>${formatDate(booking.date)}</strong></div>
          <div><small>Time</small><strong>${escapeHtml(booking.timeSlot)}</strong></div>
          <div><small>Address</small><strong>${escapeHtml(booking.address)}</strong></div>
          ${booking.phone ? `<div><small>Phone</small><strong>${escapeHtml(booking.phone)}</strong></div>` : ""}
          ${booking.description ? `<div class="booking-description"><small>Service details</small><strong>${escapeHtml(booking.description)}</strong></div>` : ""}
        </div>
        <span class="status ${booking.status}">${booking.status}</span>
        ${renderUserLocation(booking)}
        <div class="booking-actions">
          ${booking.status === "PENDING" ? `<button class="button button-ghost booking-edit-button" type="button" data-edit-booking="${booking.id}">Edit booking</button>` : ""}
          ${booking.status === "IN_PROGRESS" ? `<button class="button button-primary" type="button" data-request-completion="${booking.id}">Mark service complete</button>` : ""}
          ${booking.status === "COMPLETION_REQUESTED" ? `<span class="tracking-indicator">Waiting for admin confirmation</span>` : ""}
          ${booking.providerTrackingActive ? `<span class="tracking-indicator"><i></i> Professional location sharing</span>` : ""}
        </div>
      </article>
    `).join("") : `<div class="empty-state"><div class="empty-icon">⌂</div><h3>No bookings yet</h3><p>Choose a trusted expert and your booking will appear here.</p><a class="button button-primary" href="#booking">Book a service <span>→</span></a></div>`;
    document.querySelectorAll("[data-edit-booking]").forEach((button) => {
      button.addEventListener("click", () => showBookingEditor(bookings.find((item) => item.id === Number(button.dataset.editBooking))));
    });
    document.querySelectorAll("[data-request-completion]").forEach((button) => {
      button.addEventListener("click", requestBookingCompletion);
    });
  } catch (error) {
    if (recent && recent.userId === user.id) {
      $("totalBookings").textContent = "—";
      $("pendingBookings").textContent = "—";
      $("completedBookings").textContent = "—";
      $("completedHistory").hidden = true;
      $("bookingList").innerHTML = `
        <div class="offline-booking-note"><strong>Showing the latest booking saved on this browser.</strong><p>Reconnect to the backend to load your full booking history and make changes.</p><button type="button" class="button button-ghost" id="retryBookings">Try again</button></div>
        <article class="booking-item offline-cached-booking">
          <div class="booking-main"><div class="booking-icon">${serviceIcon(recent.service)}</div><div><h3>${escapeHtml(recent.service)}</h3><p>Booking ID: <b>SP-${String(recent.id).padStart(5, "0")}</b></p></div></div>
          <div class="booking-details"><div><small>Date</small><strong>${formatDate(recent.date)}</strong></div><div><small>Time</small><strong>${escapeHtml(recent.timeSlot)}</strong></div><div><small>Address</small><strong>${escapeHtml(recent.address)}</strong></div>${recent.phone ? `<div><small>Phone</small><strong>${escapeHtml(recent.phone)}</strong></div>` : ""}</div>
          <span class="status ${recent.status}">${escapeHtml(recent.status || "PENDING")}</span>
        </article>`;
    } else {
      $("bookingList").innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><h3>Could not load bookings</h3><p>${escapeHtml(error.message)}</p><button type="button" class="button button-ghost" id="retryBookings">Try again</button></div>`;
    }
    $("retryBookings")?.addEventListener("click", renderDashboard);
  }
}

async function requestBookingCompletion(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await api(`/bookings/${button.dataset.requestCompletion}/completion-request`, { method: "PATCH" });
    toast("Completion sent to the admin for confirmation");
    await renderDashboard();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

function renderUserLocation(booking) {
  const hasProvider = booking.providerTrackingActive && booking.providerLatitude != null && booking.providerLongitude != null;
  const map = hasProvider
    ? mapEmbed(booking.providerLatitude, booking.providerLongitude, "Professional's shared location")
    : hasLocation(booking) ? mapEmbed(booking.latitude, booking.longitude, "Your service location") : "";
  if (!map && !booking.providerTrackingActive) return "";
  return `
    <div class="booking-location-panel">
      <div class="booking-location-heading">
        <strong>${hasProvider ? "Professional's last shared location" : booking.providerTrackingActive ? "Waiting for professional's location" : "Your service location"}</strong>
        <small>${hasProvider ? `Last update: ${formatDateTime(booking.providerLocationUpdatedAt)}` : booking.providerTrackingActive ? "Location sharing is on; waiting for the next update." : "Location pin saved with your booking."}</small>
      </div>
      ${map ? `<div class="booking-live-map">${map}</div>` : ""}
      ${hasProvider && hasLocation(booking) ? `<a class="map-directions-link" href="${directionsUrl(booking)}" target="_blank" rel="noopener noreferrer">Open route to your address ↗</a>` : ""}
      ${!hasProvider && hasLocation(booking) ? `<a class="map-directions-link" href="https://www.openstreetmap.org/?mlat=${booking.latitude}&mlon=${booking.longitude}#map=16/${booking.latitude}/${booking.longitude}" target="_blank" rel="noopener noreferrer">Open service location ↗</a>` : ""}
    </div>`;
}

function showBookingEditor(booking, isAdmin = false) {
  if (!booking || (!isAdmin && booking.status !== "PENDING")) return;
  let modal = $("bookingEditor");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "bookingEditor";
    modal.className = "profile-editor";
    document.body.appendChild(modal);
  }
  const serviceOptions = services.map((service) => `<option value="${service.name}" ${booking.service === service.name ? "selected" : ""}>${service.name}</option>`).join("");
  const timeOptions = ["09:00 AM - 12:00 PM", "12:00 PM - 03:00 PM", "03:00 PM - 06:00 PM", "06:00 PM - 09:00 PM"]
    .map((time) => `<option ${booking.timeSlot === time ? "selected" : ""}>${time}</option>`).join("");
  const today = new Date();
  const minDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().split("T")[0];
  modal.innerHTML = `
    <form class="profile-editor-card booking-editor-card" id="bookingEditorForm">
      <button type="button" class="profile-editor-close" id="closeBookingEditor" aria-label="Close">×</button>
      <span class="eyebrow">Booking SP-${String(booking.id).padStart(5, "0")}</span>
      <h2>Correct booking details</h2>
      <div class="booking-editor-grid">
        <label>Full name<input id="editBookingName" maxlength="80" required value="${escapeHtml(booking.customerName)}"></label>
        <label>Phone number<input id="editBookingPhone" maxlength="20" required value="${escapeHtml(booking.phone || "")}"></label>
        ${isAdmin ? `<label class="full">Contact email<input id="editBookingEmail" type="email" required value="${escapeHtml(booking.email)}"></label>` : ""}
        <label>Service<select id="editBookingService" required>${serviceOptions}</select></label>
        <label>Date<input id="editBookingDate" type="date" min="${minDate}" required value="${escapeHtml(booking.date)}"></label>
        <label class="full">Time slot<select id="editBookingTime" required>${timeOptions}</select></label>
        <label class="full">Full service address<textarea id="editBookingAddress" maxlength="500" required>${escapeHtml(booking.address)}</textarea></label>
        <label class="full">Problem details<textarea id="editBookingDescription" maxlength="1000">${escapeHtml(booking.description || "")}</textarea></label>
      </div>
      <div class="booking-location-panel editor-location-panel">
        <div class="booking-location-heading"><strong>Map location</strong><small>Update the pin if the service address changed.</small></div>
        <div class="booking-live-map" id="editBookingMap">${hasLocation(booking) ? mapEmbed(booking.latitude, booking.longitude, "Current booking location") : `<div class="admin-no-map">No exact location saved</div>`}</div>
        <button class="location-button" type="button" id="editBookingUseLocation">⌖ Update to my current location</button>
      </div>
      <input type="hidden" id="editBookingLatitude" value="${booking.latitude ?? ""}">
      <input type="hidden" id="editBookingLongitude" value="${booking.longitude ?? ""}">
      <button type="submit" class="button button-primary full-button" id="saveBookingEdit">Save booking changes <span>→</span></button>
    </form>`;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeBookingEditor").addEventListener("click", () => modal.classList.remove("show"));
  $("editBookingUseLocation").addEventListener("click", () => {
    const button = $("editBookingUseLocation");
    if (!navigator.geolocation) return toast("Location is not supported by this browser");
    button.disabled = true;
    navigator.geolocation.getCurrentPosition((position) => {
      const { latitude, longitude } = position.coords;
      $("editBookingLatitude").value = latitude;
      $("editBookingLongitude").value = longitude;
      $("editBookingMap").innerHTML = mapEmbed(latitude, longitude, "Updated booking location");
      button.disabled = false;
      toast("Booking map pin updated");
    }, () => {
      button.disabled = false;
      toast("Unable to access location. Please allow location permission.");
    }, { enableHighAccuracy: true, timeout: 10000 });
  });
  $("bookingEditorForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("saveBookingEdit");
    button.disabled = true;
    try {
      await api(`/bookings/${booking.id}`, { method: "PATCH", body: JSON.stringify({
        customerName: $("editBookingName").value.trim(),
        email: isAdmin ? $("editBookingEmail").value.trim() : currentUser().email,
        phone: $("editBookingPhone").value.trim(),
        service: $("editBookingService").value,
        date: $("editBookingDate").value,
        timeSlot: $("editBookingTime").value,
        address: $("editBookingAddress").value.trim(),
        description: $("editBookingDescription").value.trim(),
        latitude: $("editBookingLatitude").value ? Number($("editBookingLatitude").value) : null,
        longitude: $("editBookingLongitude").value ? Number($("editBookingLongitude").value) : null
      }) });
      modal.classList.remove("show");
      if (isAdmin) await renderAdmin();
      else await renderDashboard();
      toast("Booking details updated");
    } catch (error) {
      showInlineError(event.target, error.message);
    } finally {
      button.disabled = false;
    }
  });
}

async function renderAdmin() {
  const user = currentUser();
  if (!user || user.role !== "ADMIN") return;
  try {
    const bookings = await api("/bookings");
    const previousBookings = window.adminBookingsCache || [];
    const previousStatuses = new Map(previousBookings.map((booking) => [booking.id, booking.status]));
    const newCompletionRequests = bookings.filter((booking) =>
      booking.status === "COMPLETION_REQUESTED" && previousStatuses.get(booking.id) !== "COMPLETION_REQUESTED");
    window.adminBookingsCache = bookings;
    $("adminTotal").textContent = bookings.length;
    $("adminPending").textContent = bookings.filter((item) => item.status === "PENDING").length;
    $("adminInProgress").textContent = bookings.filter((item) => item.status === "IN_PROGRESS").length;
    $("adminAwaiting").textContent = bookings.filter((item) => item.status === "COMPLETION_REQUESTED").length;
    $("adminCompleted").textContent = bookings.filter((item) => item.status === "COMPLETED").length;
    $("adminCancelled").textContent = bookings.filter((item) => item.status === "CANCELLED").length;
    renderAdminCompletedBookings(bookings);
    applyAdminFilters();
    if (newCompletionRequests.length) {
      const count = newCompletionRequests.length;
      toast(`${count} customer ${count === 1 ? "marked a service" : "marked services"} complete. Please confirm.`);
    }
  } catch (error) {
    $("adminBookings").innerHTML = `<div class="empty-state"><div class="empty-icon">!</div><h3>Could not load bookings</h3><p>${escapeHtml(error.message)}</p><p>Start the ServicePilot backend, then use Refresh to load and manage customer bookings.</p><button type="button" class="button button-ghost" id="retryAdminBookings">Try again</button></div>`;
    $("retryAdminBookings")?.addEventListener("click", renderAdmin);
  }
}

function renderAdminCompletedBookings(bookings) {
  const completed = bookings
    .filter((booking) => booking.status === "COMPLETED")
    .sort((a, b) => new Date(b.completedAt || b.createdAt) - new Date(a.completedAt || a.createdAt));
  $("adminCompletedCount").textContent = `${completed.length} ${completed.length === 1 ? "booking" : "bookings"}`;
  $("adminCompletedBookings").innerHTML = completed.length ? completed.map((booking) => `
    <article class="completed-item">
      <div class="completed-icon">${serviceIcon(booking.service)}</div>
      <div class="admin-completed-summary">
        <h4>${escapeHtml(booking.service)} · SP-${String(booking.id).padStart(5, "0")}</h4>
        <p>${escapeHtml(booking.customerName)} · ${escapeHtml(booking.address)}</p>
        <small>Completed ${escapeHtml(formatDateTime(booking.completedAt) || "date not recorded")}</small>
      </div>
      <button type="button" class="admin-detail-button" data-completed-detail="${booking.id}">View booking</button>
    </article>
  `).join("") : `<div class="empty-state"><p>Completed services will be saved here.</p></div>`;
  document.querySelectorAll("[data-completed-detail]").forEach((button) => {
    button.addEventListener("click", () => showAdminDetails(Number(button.dataset.completedDetail)));
  });
}

function renderAdminStatusOptions(status) {
  const statuses = [
    ["PENDING", "Pending"],
    ["IN_PROGRESS", "In progress"],
    ["COMPLETION_REQUESTED", "Awaiting confirmation"],
    ["COMPLETED", "Completed"],
    ["CANCELLED", "Cancelled"]
  ];
  const actions = {
    PENDING: [["IN_PROGRESS", "Start servicing"], ["CANCELLED", "Cancel booking"]],
    IN_PROGRESS: [["COMPLETED", "Complete service"], ["CANCELLED", "Cancel booking"]],
    COMPLETION_REQUESTED: [["COMPLETED", "Confirm completion"], ["IN_PROGRESS", "Reopen service"]],
    COMPLETED: [],
    CANCELLED: []
  };
  const statusOptions = statuses.map(([value, label]) =>
    `<option value="${value}"${value === status ? " selected" : ""} disabled>${label}</option>`
  ).join("");
  const actionOptions = (actions[status] || []).map(([value, label]) =>
    `<option value="${value}">${label}</option>`
  ).join("");

  return `<optgroup label="Booking status">${statusOptions}</optgroup>${actionOptions ? `<optgroup label="Available actions">${actionOptions}</optgroup>` : ""}`;
}

function applyAdminFilters() {
  const bookings = window.adminBookingsCache || [];
  const query = ($("adminSearch")?.value || "").trim().toLowerCase();
  const status = $("adminFilter")?.value || "OPEN";
  const filtered = bookings.filter((booking) => {
    const matchesStatus = status === "ALL"
      || (status === "OPEN" && booking.status !== "COMPLETED" && booking.status !== "CANCELLED")
      || booking.status === status;
    const haystack = `${booking.id} ${booking.customerName} ${booking.email} ${booking.phone || ""} ${booking.service} ${booking.address}`.toLowerCase();
    return matchesStatus && (!query || haystack.includes(query));
  });

  if (!filtered.length) {
    $("adminBookings").innerHTML = `<div class="empty-state"><div class="empty-icon">⌕</div><h3>No bookings found</h3><p>Try a different search or status filter.</p></div>`;
    return;
  }

  $("adminBookings").innerHTML = filtered.map((booking) => `
    <article class="admin-booking-card ${booking.status.toLowerCase()}">
      <div class="admin-card-top">
        <div class="admin-service"><span class="admin-service-icon">${serviceIcon(booking.service)}</span><div><small>SP-${String(booking.id).padStart(5, "0")}</small><h3>${escapeHtml(booking.service)}</h3></div></div>
        <span class="status ${booking.status}">${booking.status}</span>
      </div>
      <div class="admin-card-details">
        <div><small>Customer</small><strong>${escapeHtml(booking.customerName)}</strong><span>${escapeHtml(booking.email)}</span></div>
        <div><small>Phone</small><strong>${escapeHtml(booking.phone || "Not provided")}</strong></div>
        <div><small>Date & time</small><strong>${formatDate(booking.date)}</strong><span>${escapeHtml(booking.timeSlot)}</span></div>
        <div><small>Customer service location</small><strong>${escapeHtml(booking.address)}</strong>${hasLocation(booking) ? `<span>${Number(booking.latitude).toFixed(4)}, ${Number(booking.longitude).toFixed(4)}</span>` : "<span>No map location</span>"}</div>
      </div>
      ${booking.description ? `<p class="admin-description"><b>Problem:</b> ${escapeHtml(booking.description)}</p>` : ""}
      <div class="admin-card-footer">
        <button type="button" class="admin-detail-button" data-detail="${booking.id}">View details</button>
        <button type="button" class="admin-detail-button" data-edit-admin="${booking.id}">Edit details</button>
        ${booking.status !== "COMPLETED" && booking.status !== "CANCELLED" ? `<button type="button" class="tracking-toggle ${booking.providerTrackingActive ? "sharing" : ""}" data-tracking="${booking.id}">${booking.providerTrackingActive ? "Stop location sharing" : "Start location sharing"}</button>` : ""}
        <label class="admin-status-control"><span>Action</span><select class="status-select" data-id="${booking.id}" aria-label="Booking action">
          ${renderAdminStatusOptions(booking.status)}
        </select></label>
      </div>
    </article>
  `).join("");

  document.querySelectorAll(".status-select").forEach((select) => select.addEventListener("change", updateAdminStatus));
  document.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => showAdminDetails(Number(button.dataset.detail))));
  document.querySelectorAll("[data-edit-admin]").forEach((button) => button.addEventListener("click", () => {
    showBookingEditor(bookings.find((item) => item.id === Number(button.dataset.editAdmin)), true);
  }));
  document.querySelectorAll("[data-tracking]").forEach((button) => button.addEventListener("click", () => toggleProviderTracking(Number(button.dataset.tracking))));
}

async function updateAdminStatus(event) {
  const select = event.target;
  const booking = (window.adminBookingsCache || []).find((item) => item.id === Number(select.dataset.id));
  const previousStatus = booking?.status;
  select.disabled = true;
  try {
    await api(`/bookings/${select.dataset.id}/status?status=${select.value}`, { method: "PATCH" });
    if (select.value === "COMPLETED" || select.value === "CANCELLED") stopLocalLocationWatch(Number(select.dataset.id));
    const labels = { IN_PROGRESS: "service started", COMPLETED: "service completed and saved", CANCELLED: "booking cancelled" };
    toast(labels[select.value] || "booking updated");
    await renderAdmin();
    await renderDashboard();
  } catch (error) {
    if (previousStatus) select.value = previousStatus;
    toast(error.message);
  } finally {
    select.disabled = false;
  }
}

function stopLocalLocationWatch(id) {
  const watchId = locationWatchers.get(id);
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  locationWatchers.delete(id);
  locationUpdateTimes.delete(id);
}

async function toggleProviderTracking(id) {
  const booking = (window.adminBookingsCache || []).find((item) => item.id === id);
  if (!booking) return;
  if (booking.providerTrackingActive) {
    stopLocalLocationWatch(id);
    try {
      await api(`/bookings/${id}/tracking`, { method: "DELETE" });
      toast("Professional location sharing stopped");
      await renderAdmin();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (!navigator.geolocation) return toast("Location is not supported by this browser");
  if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    return toast("GPS sharing requires HTTPS or localhost");
  }
  navigator.geolocation.getCurrentPosition(async (position) => {
    try {
      await sendProviderLocation(id, position);
      const watchId = navigator.geolocation.watchPosition(async (nextPosition) => {
        const lastUpdate = locationUpdateTimes.get(id) || 0;
        if (Date.now() - lastUpdate < 15000) return;
        try {
          await sendProviderLocation(id, nextPosition);
        } catch (error) {
          stopLocalLocationWatch(id);
          toast(`Location update stopped: ${error.message}`);
        }
      }, (error) => {
        stopLocalLocationWatch(id);
        toast(`Location sharing stopped: ${error.message || "GPS is unavailable"}`);
      }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
      locationWatchers.set(id, watchId);
      toast("Professional location sharing started");
      await renderAdmin();
    } catch (error) {
      toast(error.message);
    }
  }, (error) => {
    toast(`Unable to start GPS sharing: ${error.message || "Location permission was denied"}`);
  }, { enableHighAccuracy: true, timeout: 15000 });
}

async function sendProviderLocation(id, position) {
  await api(`/bookings/${id}/tracking`, {
    method: "PATCH",
    body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude })
  });
  locationUpdateTimes.set(id, Date.now());
}

function showAdminDetails(id) {
  const booking = (window.adminBookingsCache || []).find((item) => item.id === id);
  if (!booking) return;
  let modal = $("adminDetails");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "adminDetails";
    modal.className = "admin-details";
    document.body.appendChild(modal);
  }
  const providerMap = booking.providerLatitude != null && booking.providerLongitude != null
    ? `<section><small>Professional's last shared location</small>${mapEmbed(booking.providerLatitude, booking.providerLongitude, "Professional's shared location")}</section>`
    : "";
  const map = hasLocation(booking) || providerMap
    ? `<div class="location-map-pair">${hasLocation(booking) ? `<section><small>Customer service location</small>${mapEmbed(booking.latitude, booking.longitude, "Customer's saved service location")}</section>` : `<div class="admin-no-map">No exact customer location was shared</div>`}${providerMap}</div>`
    : `<div class="admin-no-map">No exact customer location was shared</div>`;
  modal.innerHTML = `
    <div class="admin-details-card" role="dialog" aria-modal="true">
      <button type="button" class="profile-editor-close" id="closeAdminDetails">×</button>
      <span class="eyebrow">Booking SP-${String(booking.id).padStart(5, "0")}</span>
      <h2>${escapeHtml(booking.service)}</h2>
      <span class="status ${booking.status}">${booking.status}</span>
      <div class="admin-details-grid">
        <div><small>Customer</small><strong>${escapeHtml(booking.customerName)}</strong></div>
        <div><small>Email</small><strong>${escapeHtml(booking.email)}</strong></div>
        <div><small>Phone</small><strong>${escapeHtml(booking.phone || "Not provided")}</strong></div>
        <div><small>Scheduled</small><strong>${formatDate(booking.date)} · ${escapeHtml(booking.timeSlot)}</strong></div>
        <div class="full"><small>Full address</small><strong>${escapeHtml(booking.address)}</strong></div>
        <div class="full"><small>Problem details</small><strong>${escapeHtml(booking.description || "No extra details")}</strong></div>
      </div>
      <div class="admin-details-map ${providerMap ? "has-provider-map" : ""}">${map}</div>
      <div class="tracking-detail">
        <strong>Professional location sharing</strong>
        <span>${booking.providerTrackingActive && booking.providerLatitude != null ? `Sharing · last updated ${formatDateTime(booking.providerLocationUpdatedAt)} · ${Number(booking.providerLatitude).toFixed(5)}, ${Number(booking.providerLongitude).toFixed(5)}` : "Not currently sharing"}</span>
        ${booking.providerTrackingActive && booking.providerLatitude != null && booking.providerLongitude != null && hasLocation(booking)
          ? `<a class="map-directions-link" href="${directionsUrl(booking)}" target="_blank" rel="noopener noreferrer">Open route to customer ↗</a>` : ""}
      </div>
      ${booking.completedAt ? `<div class="admin-completed-time">✓ Completed on ${escapeHtml(formatDateTime(booking.completedAt))}</div>` : ""}
    </div>
  `;
  requestAnimationFrame(() => modal.classList.add("show"));
  $("closeAdminDetails").addEventListener("click", () => modal.classList.remove("show"));
}

function getAIResponse(message) {
  const text = message.toLowerCase();
  if (text.includes("electric") || text.includes("light") || text.includes("fan") || text.includes("wiring")) return "⚡ For electrical work, I recommend our Electrical service starting from ₹299. Avoid exposed wires and switch off power if there are sparks.";
  if (text.includes("pipe") || text.includes("tap") || text.includes("leak") || text.includes("plumb") || text.includes("water")) return "🔧 You should book Plumbing starting from ₹249 for leaks, tap repairs or blockages.";
  if (text.includes("clean")) return "🧹 Home Cleaning starts from ₹499. We can help with deep kitchen, bathroom or complete home cleaning.";
  if (text.includes("ac") || text.includes("cool")) return "❄ AC Repair starts from ₹399 for servicing, filter cleaning and cooling problems.";
  if (text.includes("paint") || text.includes("wall")) return "🎨 Our Painting service can help with touch-ups and interior or exterior painting.";
  if (text.includes("fridge") || text.includes("washing") || text.includes("appliance")) return "🛠 Appliance Repair starts from ₹349 for common household appliance issues.";
  if (text.includes("price") || text.includes("cost")) return "Starting prices: Electrical ₹299, Plumbing ₹249, Cleaning ₹499, AC ₹399, Painting ₹499, Appliance ₹349.";
  if (text.includes("book")) return "You can choose a service in the Services page, then select date, time and address in the booking form.";
  return "I can help with Electrical, Plumbing, Cleaning, AC Repair, Painting and Appliance Repair. Please describe your issue.";
}

document.addEventListener("DOMContentLoaded", () => {
  renderServices();
  setupLocation();
  $("adminSearch")?.addEventListener("input", applyAdminFilters);
  $("adminFilter")?.addEventListener("change", applyAdminFilters);
  document.querySelectorAll("[data-admin-filter]").forEach((button) => button.addEventListener("click", () => {
    $("adminFilter").value = button.dataset.adminFilter;
    applyAdminFilters();
    $("adminBookings").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  $("adminRefresh")?.addEventListener("click", () => { renderAdmin(); toast("Bookings refreshed"); });
  $("menuToggle").addEventListener("click", () => $("navbarMenu").classList.toggle("show"));
  $("signupForm").addEventListener("submit", submitSignup);
  $("loginForm").addEventListener("submit", submitLogin);
  $("bookingForm").addEventListener("submit", submitBooking);
  $("dashboardLogout").addEventListener("click", logout);
  $("editProfile")?.addEventListener("click", showProfileEditor);
  $("contactForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/contact", { method: "POST", body: JSON.stringify({
        name: $("contactName").value.trim(), email: $("contactEmail").value.trim(),
        subject: $("contactSubject").value.trim(), message: $("contactMessage").value.trim()
      }) });
      event.target.reset();
      toast("Thank you! Your message has been sent.");
    } catch (error) { toast(error.message); }
  });
  document.querySelectorAll("[data-dashboard-view]").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll(".sidebar-link").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const isAdmin = button.dataset.dashboardView === "admin";
    $("userView").hidden = isAdmin;
    $("adminView").hidden = !isAdmin;
    if (isAdmin) renderAdmin();
  }));
  $("chatToggle").addEventListener("click", () => $("chatWindow").classList.toggle("open"));
  $("chatClose").addEventListener("click", () => $("chatWindow").classList.remove("open"));
  $("chatForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("chatInput");
    const message = input.value.trim();
    if (!message) return;
    const node = document.createElement("div");
    node.className = "user-message";
    node.textContent = message;
    $("chatMessages").appendChild(node);
    input.value = "";
    setTimeout(() => {
      const reply = document.createElement("div");
      reply.className = "bot-message";
      reply.textContent = getAIResponse(message);
      $("chatMessages").appendChild(reply);
      $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
    }, 400);
  });
  window.addEventListener("hashchange", navigate);
  navigate();
  restoreSession();
  window.setInterval(() => {
    if (location.hash !== "#dashboard") return;
    if (!$("userView").hidden) renderDashboard();
    if (!$("adminView").hidden) renderAdmin();
  }, 5000);
});

async function restoreSession() {
  if (!currentUser()) return;
  try {
    const user = await api("/auth/me");
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    if (error.message.startsWith("Cannot connect to the backend.")) {
      toast(error.message);
      return;
    }
    localStorage.removeItem(USER_KEY);
    if (location.hash === "#dashboard") toast("Your session expired. Please sign in again.");
  }
  updateNavbar();
  if (location.hash === "#dashboard") renderDashboard();
}
