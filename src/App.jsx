import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./services/api";
import { connectRealtime } from "./services/realtime";
import "./App.css";

const destinations = ["Islamabad", "Hunza Valley", "Skardu", "Karachi"];
const destinationImages = [
  "https://images.unsplash.com/photo-1597074866923-dc0589150358?w=700",
  "https://images.unsplash.com/photo-1599930113854-d6d7fd521f10?w=700",
  "https://images.unsplash.com/photo-1581791534721-e599df4417f7?w=700",
  "https://images.unsplash.com/photo-1570168007204-dfb528c6958f?w=700"
];

function dateTime(value, options = {}) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString(undefined, options);
}

function journeyFromApi(journey) {
  return {
    ...journey,
    id: String(journey._id || journey.id),
    type: journey.transportType || journey.type,
    from: journey.origin || journey.from,
    to: journey.destination || journey.to,
    time: dateTime(journey.departureDateTime, { hour: "2-digit", minute: "2-digit" }),
    arrival: dateTime(journey.arrivalDateTime, { hour: "2-digit", minute: "2-digit" }),
    price: journey.ticketPrice ?? journey.price ?? 0,
    seats: journey.availableSeats ?? journey.seats ?? 0
  };
}

function bookingFromApi(booking) {
  return {
    ...booking,
    id: String(booking._id || booking.id),
    bookingId: booking.bookingReference || booking.bookingId,
    company: booking.company || booking.journey?.company,
    from: booking.from || booking.journey?.origin,
    to: booking.to || booking.journey?.destination,
    passengers: booking.passengers ?? booking.seat ?? 1,
    price: booking.totalPrice ?? booking.price ?? 0,
    date: dateTime(booking.travelDate || booking.departureDateTime),
    status: booking.status || "confirmed",
    paymentStatus: booking.paymentStatus || "unpaid"
  };
}

function formatPrice(value) {
  return `Rs. ${Number(value || 0).toLocaleString()}`;
}

function JourneyCard({ journey, onSelect, action = "View journey" }) {
  return (
    <article className="tripCard">
      <div><span className="sectionTag">{journey.type?.toUpperCase()}</span><h3>{journey.company}</h3><p>{journey.from} → {journey.to}</p></div>
      <div><strong>{journey.time}</strong><small>Departure · {dateTime(journey.departureDateTime, { dateStyle: "medium" })}</small></div>
      <div><strong>{journey.arrival}</strong><small>Arrival</small></div>
      <div><strong>{formatPrice(journey.price)}</strong><small>{journey.seats} seats available</small></div>
      {onSelect && <button className="signup" onClick={() => onSelect(journey)}>{action}</button>}
    </article>
  );
}

export default function App() {
  const [page, setPage] = useState("Home");
  const [transport, setTransport] = useState("Bus");
  const [from, setFrom] = useState("Lahore");
  const [to, setTo] = useState("Islamabad");
  const [date, setDate] = useState("");
  const [journeys, setJourneys] = useState([]);
  const [managedJourneys, setManagedJourneys] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [selected, setSelected] = useState(null);
  const [passengers, setPassengers] = useState(1);
  const [activeBooking, setActiveBooking] = useState(null);
  const [lastPayment, setLastPayment] = useState(null);
  const [paymentOutcome, setPaymentOutcome] = useState("approved");
  const [authUser, setAuthUser] = useState(null);
  const [token, setToken] = useState(() => sessionStorage.getItem("travelease_token"));
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [passengerName, setPassengerName] = useState("");
  const [passengerEmail, setPassengerEmail] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newTransport, setNewTransport] = useState("Bus");
  const [newFrom, setNewFrom] = useState("");
  const [newTo, setNewTo] = useState("");
  const [newPrice, setNewPrice] = useState("2500");
  const [newSeats, setNewSeats] = useState("40");
  const [newDeparture, setNewDeparture] = useState("");
  const [newArrival, setNewArrival] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState("Login");
  const socketRef = useRef(null);
  const bookingAttemptRef = useRef(null);

  const go = (nextPage) => {
    setPage(nextPage);
    setError("");
    window.scrollTo(0, 0);
  };

  const setRequestError = (requestError) => {
    setError(requestError?.message || "The request could not be completed");
  };

  const refreshManagedJourneys = async () => {
    const rows = await api.get("/journeys/manage");
    setManagedJourneys(rows.map(journeyFromApi));
    return rows;
  };

  const refreshBookings = async () => {
    const rows = await api.get("/bookings?page=1&limit=100");
    const mapped = rows.map(bookingFromApi);
    setBookings(mapped);
    return mapped;
  };

  const refreshDashboard = async () => {
    const data = await api.get("/admin/dashboard");
    setDashboard(data);
    return data;
  };

  useEffect(() => {
    let current = true;
    api.get("/journeys?limit=100&status=scheduled")
      .then((rows) => { if (current) setJourneys(rows.map(journeyFromApi)); })
      .catch((requestError) => { if (current) setRequestError(requestError); });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    if (!token) {
      setAuthUser(null);
      setAuthReady(true);
      return undefined;
    }
    setAuthReady(false);
    api.get("/users/me")
      .then(({ user }) => {
        if (!current) return;
        setAuthUser(user);
        setPassengerName(user.fullName || "");
        setPassengerEmail(user.email || "");
        setProfileName(user.fullName || "");
        setProfilePhone(user.phone || "");
      })
      .catch(() => {
        sessionStorage.removeItem("travelease_token");
        if (current) {
          setToken(null);
          setAuthUser(null);
        }
      })
      .finally(() => { if (current) setAuthReady(true); });
    return () => { current = false; };
  }, [token]);

  useEffect(() => {
    if (!token || !authReady) return undefined;
    let current = true;
    const loadPageData = async () => {
      try {
        if (page === "My Bookings" || page === "Booking Management") await refreshBookings();
        if (page === "Journey Management" || page === "Operator Dashboard") await refreshManagedJourneys();
        if (page === "Operator Dashboard") await refreshBookings();
        if (page === "Admin Dashboard" && authUser?.role === "admin") await refreshDashboard();
        if (page === "User Management" && authUser?.role === "admin") {
          const result = await api.get("/users?page=1&limit=100");
          if (current) setUsers(result.users || []);
        }
      } catch (requestError) {
        if (current) setRequestError(requestError);
      }
    };
    loadPageData();
    return () => { current = false; };
  }, [page, token, authReady, authUser?.role]);

  useEffect(() => {
    if (!token || !authReady) return undefined;
    const socket = connectRealtime(token);
    socketRef.current = socket;
    socket.on("connect_error", () => setNotice("Live updates are temporarily unavailable."));
    socket.on("journey:availability", (update) => {
      const applyAvailability = (journey) => journey.id === update.journeyId
        ? { ...journey, seats: update.availableSeats, availableSeats: update.availableSeats, status: update.status }
        : journey;
      setJourneys((items) => items.map(applyAvailability));
      setManagedJourneys((items) => items.map(applyAvailability));
      setSelected((journey) => journey ? applyAvailability(journey) : journey);
    });
    socket.on("booking:status", (update) => {
      setBookings((items) => items.map((booking) => booking.id === update.bookingId
        ? { ...booking, status: update.status, paymentStatus: update.paymentStatus || booking.paymentStatus }
        : booking));
      setActiveBooking((booking) => booking?.id === update.bookingId
        ? { ...booking, status: update.status, paymentStatus: update.paymentStatus || booking.paymentStatus }
        : booking);
    });
    socket.on("booking:created", () => {
      setNotice("A new booking was created.");
      if (authUser?.role === "admin") refreshDashboard().catch(() => {});
      if (["admin", "operator"].includes(authUser?.role)) refreshBookings().catch(() => {});
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, authReady, authUser?.role]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !selected?.id) return undefined;
    socket.emit("journey:subscribe", selected.id);
    return () => socket.emit("journey:unsubscribe", selected.id);
  }, [selected?.id]);

  const results = useMemo(() => journeys.filter((journey) =>
    journey.status === "scheduled" && new Date(journey.departureDateTime) > new Date() &&
    journey.type === transport &&
    journey.from?.toLowerCase().includes(from.toLowerCase()) &&
    journey.to?.toLowerCase().includes(to.toLowerCase()) &&
    (!date || String(journey.departureDateTime || "").slice(0, 10) === date)
  ), [journeys, transport, from, to, date]);

  async function searchJourneys(type = transport, origin = from, destination = to) {
    if (!origin.trim() || !destination.trim()) {
      setError("Please enter both departure and destination cities.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ transportType: type, origin, destination, status: "scheduled", limit: "100" });
      if (date) query.set("travelDate", date);
      const rows = await api.get(`/journeys?${query.toString()}`);
      setJourneys(rows.map(journeyFromApi));
      setTransport(type);
      setFrom(origin);
      setTo(destination);
      go("Search Results");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (authMode === "Register") {
        await api.post("/auth/register", { fullName: authName, email: authEmail, password: authPassword });
      }
      const result = await api.post("/auth/login", { email: authEmail, password: authPassword });
      sessionStorage.setItem("travelease_token", result.token);
      setToken(result.token);
      setAuthUser(result.user);
      setPassengerName(result.user.fullName || "");
      setPassengerEmail(result.user.email || "");
      setNotice(authMode === "Register" ? "Account created and signed in." : "Welcome back.");
      setAuthPassword("");
      go("Home");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    setLoading(true);
    try { await api.post("/auth/logout", {}); } catch { /* Clear local session even if offline. */ }
    sessionStorage.removeItem("travelease_token");
    setToken(null);
    setAuthUser(null);
    setBookings([]);
    setNotice("You have been signed out.");
    go("Home");
    setLoading(false);
  }

  async function createBooking(event) {
    event?.preventDefault();
    if (!authUser || authUser.role !== "customer") {
      setNotice("Sign in with a customer account to book a journey.");
      setAuthMode("Login");
      return go("Login");
    }
    if (!selected) return setError("Choose a journey before booking.");
    setLoading(true);
    setError("");
    try {
      const bookingPayload = {
        journeyId: selected.id,
        passengers,
        passengerName,
        email: passengerEmail
      };
      const fingerprint = JSON.stringify(bookingPayload);
      if (bookingAttemptRef.current?.fingerprint !== fingerprint) {
        bookingAttemptRef.current = { fingerprint, key: crypto.randomUUID() };
      }
      const result = await api.post("/bookings", bookingPayload, {
        headers: { "Idempotency-Key": bookingAttemptRef.current.key }
      });
      bookingAttemptRef.current = null;
      const booking = bookingFromApi(result.booking);
      setActiveBooking(booking);
      setBookings((items) => [booking, ...items]);
      setLastPayment(null);
      setNotice("Journey booking saved to your account.");
      go("Confirmation");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function runSandboxPayment() {
    if (!activeBooking) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.post("/payments/sandbox", {
        bookingId: activeBooking.id,
        paymentMethod: "sandbox_card",
        testOutcome: paymentOutcome
      });
      setLastPayment(result.payment);
      const updatedBooking = bookingFromApi(result.booking);
      setActiveBooking(updatedBooking);
      setBookings((items) => items.map((item) => item.id === updatedBooking.id ? updatedBooking : item));
      setNotice(result.message);
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function cancelBooking(booking) {
    setLoading(true);
    setError("");
    try {
      const result = await api.patch(`/bookings/${booking.id}/cancel`, {});
      const updated = bookingFromApi(result.booking);
      setBookings((items) => items.map((item) => item.id === updated.id ? updated : item));
      setNotice("Booking cancelled. Reserved seats were released.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function addJourney(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.post("/journeys", {
        company: newCompany,
        transportType: newTransport,
        origin: newFrom,
        destination: newTo,
        departureDateTime: new Date(newDeparture).toISOString(),
        arrivalDateTime: new Date(newArrival).toISOString(),
        ticketPrice: Number(newPrice),
        totalSeats: Number(newSeats)
      });
      await refreshManagedJourneys();
      setNewFrom("");
      setNewTo("");
      setNewDeparture("");
      setNewArrival("");
      setNotice("Journey added.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function deleteJourney(journey) {
    if (!window.confirm(`Delete the journey from ${journey.from} to ${journey.to}?`)) return;
    setLoading(true);
    try {
      await api.delete(`/journeys/${journey.id}`);
      setManagedJourneys((items) => items.filter((item) => item.id !== journey.id));
      setNotice("Journey deleted.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function changeJourneyStatus(journey, status) {
    setLoading(true);
    try {
      await api.put(`/journeys/${journey.id}`, { status });
      await refreshManagedJourneys();
      setNotice("Journey status updated.");
    } catch (requestError) {
      setRequestError(requestError);
      refreshManagedJourneys().catch(() => {});
    } finally {
      setLoading(false);
    }
  }

  async function updateUserRole(userId, role) {
    setLoading(true);
    try {
      const result = await api.patch(`/users/${userId}/role`, { role });
      setUsers((items) => items.map((userItem) => userItem._id === userId ? result.user : userItem));
      setNotice("User role updated.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function deleteUser(userId) {
    if (!window.confirm("Delete this user account?")) return;
    setLoading(true);
    try {
      await api.delete(`/users/${userId}`);
      setUsers((items) => items.filter((userItem) => userItem._id !== userId));
      setNotice("User deleted.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await api.patch("/users/me", { fullName: profileName, phone: profilePhone });
      setAuthUser(result.user);
      setNotice("Profile updated.");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setLoading(true);
    try {
      await api.patch("/users/me/password", { currentPassword, newPassword });
      sessionStorage.removeItem("travelease_token");
      setToken(null);
      setAuthUser(null);
      setCurrentPassword("");
      setNewPassword("");
      setNotice("Password changed. Sign in again.");
      go("Login");
    } catch (requestError) {
      setRequestError(requestError);
    } finally {
      setLoading(false);
    }
  }

  const nav = ["Home", "Destinations", "My Bookings"];

  return (
    <div className="app">
      <nav className="navbar">
        <a className="logo" onClick={() => go("Home")}><span>✦</span> TravelEase</a>
        <div className="navlinks">
          {nav.map((item) => <a key={item} onClick={() => go(item)}>{item}</a>)}
          {authUser && ["operator", "admin"].includes(authUser.role) && <a onClick={() => go("Operator Dashboard")}>Operator</a>}
          {authUser?.role === "admin" && <a onClick={() => go("Admin Dashboard")}>Admin</a>}
        </div>
        <div className="navactions">
          {authUser ? <>
            <button className="login" onClick={() => go("Profile")}>{authUser.fullName}</button>
            <button className="signup" onClick={logout} disabled={loading}>Log out</button>
          </> : <>
            <button className="login" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button>
            <button className="signup" onClick={() => { setAuthMode("Register"); go("Register"); }}>Sign Up ↗</button>
          </>}
        </div>
      </nav>

      {(notice || error) && <div className={error ? "appNotice errorNotice" : "appNotice"} role={error ? "alert" : "status"}>
        <span>{error || notice}</span><button onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss message">×</button>
      </div>}
      {loading && <div className="loadingBar" aria-label="Loading" />}

      {page === "Home" && <>
        <section className="hero" id="home">
          <div className="heroContent">
            <div className="eyebrow">✦ YOUR JOURNEY, OUR PRIORITY</div>
            <h1>Explore the world.<br/><span>Travel with ease.</span></h1>
            <p>Discover amazing destinations and book your bus, train or flight tickets — all in one place.</p>
            <div className="heroButtons"><button className="primaryBtn" onClick={() => searchJourneys()}>Explore journeys →</button><a className="secondaryBtn" href="#destinations">Discover places</a></div>
            <div className="heroStats"><div><strong>3+</strong><small>Transport options</small></div><div><strong>Easy</strong><small>Booking experience</small></div><div><strong>24/7</strong><small>Access anywhere</small></div></div>
          </div>
          <div className="heroImage"><img src="https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1100" alt="Mountain travel destination"/><div className="imageBadge">✦ <div><strong>Find your next adventure</strong><small>Every journey starts somewhere.</small></div></div></div>
        </section>
        <section className="searchSection">
          <div className="searchHeading"><div><span className="sectionTag">PLAN YOUR TRIP</span><h2>Where would you like to go?</h2></div></div>
          <div className="searchBox">
            <div className="transportTabs">{["Bus", "Train", "Flight"].map((item) => <button key={item} className={transport === item ? "tab active" : "tab"} onClick={() => setTransport(item)}>{item}</button>)}</div>
            <div className="searchFields">
              <label><span>FROM</span><div className="field"><input value={from} onChange={(event) => setFrom(event.target.value)} /></div></label>
              <button className="swap" onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
              <label><span>TO</span><div className="field"><input value={to} onChange={(event) => setTo(event.target.value)} /></div></label>
              <label><span>TRAVEL DATE</span><div className="field"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div></label>
              <button className="searchBtn" onClick={() => searchJourneys()}>Search journeys →</button>
            </div>
          </div>
        </section>
        <DestinationSection onExplore={(destination) => searchJourneys(transport, from, destination)} />
      </>}

      {page === "Destinations" && <main className="innerPage"><span className="sectionTag">EXPLORE PAKISTAN</span><h1>Popular destinations</h1><p className="muted">Choose a destination to start planning your journey.</p><DestinationCards onExplore={(destination) => searchJourneys(transport, "Lahore", destination)} /></main>}

      {page === "Search Results" && <main className="innerPage">
        <span className="sectionTag">YOUR JOURNEY</span><h1>Available journeys</h1><p className="muted">{transport} travel · {from} to {to}{date ? ` · ${date}` : ""}</p>
        <div className="transportTabs">{["Bus", "Train", "Flight"].map((item) => <button key={item} className={transport === item ? "tab active" : "tab"} onClick={() => searchJourneys(item)}>{item}</button>)}</div>
        {results.length ? results.map((journey) => <JourneyCard key={journey.id} journey={journey} onSelect={(item) => { setSelected(item); setPassengers(1); go("Journey Details"); }} />) : <div className="empty"><h3>No journeys found</h3><p>Try another route, date, or transport type.</p><button className="signup" onClick={() => searchJourneys(transport, "Lahore", transport === "Bus" ? "Islamabad" : "Karachi")}>Search a common route</button></div>}
      </main>}

      {page === "Journey Details" && selected && <main className="innerPage">
        <span className="sectionTag">JOURNEY DETAILS</span><h1>{selected.company}</h1>
        <div className="tripCard"><div><strong>{selected.from}</strong><small>{selected.time}</small></div><div>────────→</div><div><strong>{selected.to}</strong><small>{selected.arrival}</small></div><div><strong>{formatPrice(selected.price)}</strong><small>{selected.type}</small></div></div>
        <h2>Choose passenger count</h2><div className="seatGrid">{Array.from({ length: Math.min(20, selected.seats) }, (_, index) => index + 1).map((count) => <button key={count} className={`seat ${passengers === count ? "chosen" : ""}`} onClick={() => setPassengers(count)}>{count}</button>)}</div>
        <p className="muted">Each selection reserves that many seats. Specific seat numbers are not assigned by this system.</p>
        <button className="signup" onClick={() => authUser?.role === "customer" ? go("Booking") : (setNotice("Sign in with a customer account to book."), setAuthMode("Login"), go("Login"))}>Continue to booking →</button>
      </main>}

      {page === "Booking" && <main className="innerPage"><span className="sectionTag">BOOK YOUR TRIP</span><h1>Booking summary</h1>
        {selected && <div className="tripCard"><div><strong>{selected.company}</strong><small>{selected.from} → {selected.to}</small></div><div><strong>{passengers} passenger{passengers === 1 ? "" : "s"}</strong></div><div><strong>{formatPrice(selected.price * passengers)}</strong></div></div>}
        <form onSubmit={createBooking}>
          <label className="formLabel">Passenger full name<input required maxLength="120" value={passengerName} onChange={(event) => setPassengerName(event.target.value)} placeholder="Enter passenger name" /></label>
          <label className="formLabel">Passenger email<input required type="email" value={passengerEmail} onChange={(event) => setPassengerEmail(event.target.value)} placeholder="Enter passenger email" /></label>
          <button className="signup" disabled={loading || !selected}>{loading ? "Saving…" : "Confirm booking"}</button>
        </form>
        <p className="muted">The booking is saved to your account. No payment is processed unless you choose the explicitly labeled sandbox simulation.</p>
      </main>}

      {page === "Confirmation" && activeBooking && <main className="innerPage confirmation"><div className="successIcon">✓</div><span className="sectionTag">BOOKING SAVED</span><h1>Your journey is reserved</h1><p>Booking reference: <strong>{activeBooking.bookingId}</strong> · Status: {activeBooking.status}</p>
        <div className="tripCard"><div><strong>{activeBooking.company}</strong><small>{activeBooking.from} → {activeBooking.to}</small></div><div><strong>{activeBooking.passengers} passenger{activeBooking.passengers === 1 ? "" : "s"}</strong><small>{activeBooking.date}</small></div><div><strong>{formatPrice(activeBooking.price)}</strong><small>Booking total</small></div></div>
        <div className="sandboxPanel"><span className="sectionTag">TEST ONLY</span><p>This simulates a payment result. It does not contact a payment provider or move money.</p>{lastPayment && <strong>Sandbox payment: {lastPayment.status}</strong>}{activeBooking.paymentStatus === "test_succeeded" ? <p>Sandbox payment status: {activeBooking.paymentStatus}</p> : <><label className="formLabel">Sandbox outcome<select value={paymentOutcome} onChange={(event) => setPaymentOutcome(event.target.value)}><option value="approved">Test approved</option><option value="declined">Test declined</option></select></label><button className="secondaryBtn" disabled={loading} onClick={runSandboxPayment}>Run sandbox payment</button></>}</div>
        <button className="signup" onClick={() => go("My Bookings")}>View my bookings</button>
      </main>}

      {page === "My Bookings" && <main className="innerPage"><span className="sectionTag">YOUR TRAVEL</span><h1>My Bookings</h1>
        {!authUser ? <div className="empty"><h3>Sign in to view your bookings</h3><button className="signup" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button></div> : bookings.length === 0 ? <div className="empty"><h3>No bookings yet</h3><p>Your saved bookings will appear here.</p><button className="signup" onClick={() => go("Home")}>Find a journey</button></div> : bookings.map((booking) => <div className="tripCard" key={booking.id}><div><strong>{booking.company}</strong><small>{booking.from} → {booking.to}</small></div><div><strong>{booking.passengers} passenger{booking.passengers === 1 ? "" : "s"}</strong><small>{booking.date}</small></div><div><strong>{formatPrice(booking.price)}</strong><small>{booking.bookingId}</small></div><div><strong className={`bookingStatus ${booking.status}`}>{booking.status}</strong></div>{booking.status === "confirmed" && <button className="textButton" disabled={loading} onClick={() => cancelBooking(booking)}>Cancel booking</button>}</div>)}
      </main>}

      {(page === "Login" || page === "Register") && <main className="innerPage authPage"><span className="sectionTag">WELCOME TO TRAVELEASE</span><h1>{authMode === "Login" ? "Welcome back" : "Create your account"}</h1><p className="muted">Access your journeys and manage your travel.</p>
        <form onSubmit={submitAuth}>
          {authMode === "Register" && <label className="formLabel">Full name<input required maxLength="120" value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Your name" /></label>}
          <label className="formLabel">Email address<input required type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" /></label>
          <label className="formLabel">Password<input required minLength="8" maxLength="72" type="password" autoComplete={authMode === "Login" ? "current-password" : "new-password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="Enter password" /></label>
          <button className="signup" disabled={loading}>{loading ? "Please wait…" : authMode === "Login" ? "Log in" : "Create account"}</button>
        </form>
        <p className="muted">Authentication is provided by the TravelEase API.</p><button className="textButton" onClick={() => setAuthMode(authMode === "Login" ? "Register" : "Login")}>{authMode === "Login" ? "Create an account" : "Already registered? Log in"}</button>
      </main>}

      {page === "Profile" && authUser && <main className="innerPage authPage"><span className="sectionTag">YOUR ACCOUNT</span><h1>Profile</h1><p className="muted">Signed in as {authUser.email} · {authUser.role}</p>
        <form onSubmit={saveProfile}><label className="formLabel">Full name<input required value={profileName} onChange={(event) => setProfileName(event.target.value)} /></label><label className="formLabel">Phone<input value={profilePhone} onChange={(event) => setProfilePhone(event.target.value)} /></label><button className="signup" disabled={loading}>Save profile</button></form>
        <h2>Change password</h2><form onSubmit={changePassword}><label className="formLabel">Current password<input required type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label className="formLabel">New password<input required minLength="8" maxLength="72" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><button className="secondaryBtn" disabled={loading}>Change password</button></form>
      </main>}

      {(page === "Operator Dashboard" || page === "Admin Dashboard") && <main className="innerPage">
        <span className="sectionTag">TRAVELEASE MANAGEMENT</span><h1>{page}</h1><p className="muted">Monitor journeys, bookings and platform performance.</p>
        {page === "Admin Dashboard" && authUser?.role === "admin" ? <>
          <div className="dashboardGrid">{[["Total Journeys", dashboard?.totals?.journeys ?? "—"], ["Total Bookings", dashboard?.totals?.bookings ?? "—"], ["Registered Users", dashboard?.totals?.users ?? "—"], ["Sandbox Revenue", formatPrice(dashboard?.revenue?.sandbox ?? 0)]].map(([label, value]) => <div className="metric" key={label}><small>{label}</small><h2>{value}</h2></div>)}</div>
          <div className="dashboardPanel"><div className="panelHeading"><div><span className="sectionTag">OVERVIEW</span><h2>Recent bookings</h2></div><span className="demoLabel">LIVE DATA</span></div><div className="tableScroll"><table className="dashboardTable"><thead><tr><th>Reference</th><th>Customer</th><th>Journey</th><th>Amount</th><th>Status</th></tr></thead><tbody>{(dashboard?.recentBookings || []).map((booking) => <tr key={booking._id}><td>{booking.bookingReference}</td><td>{booking.customer?.fullName || booking.passengerName}</td><td>{booking.from} → {booking.to}</td><td>{formatPrice(booking.totalPrice)}</td><td>{booking.status}</td></tr>)}</tbody></table></div></div>
          <div className="managementGrid"><button onClick={() => go("Journey Management")}>Journey Management</button><button onClick={() => go("Booking Management")}>Booking Management</button><button onClick={() => go("User Management")}>User Management</button></div>
          <p className="muted">{dashboard?.revenue?.note || "Dashboard values are loaded from the API."}</p>
        </> : authUser && ["operator", "admin"].includes(authUser.role) ? <>
          <div className="dashboardGrid">{[["Managed Journeys", managedJourneys.length], ["Bookings", bookings.length], ["Scheduled", managedJourneys.filter((item) => item.status === "scheduled").length], ["Seats Available", managedJourneys.reduce((sum, item) => sum + item.seats, 0)]].map(([label, value]) => <div className="metric" key={label}><small>{label}</small><h2>{value}</h2></div>)}</div>
          <div className="managementGrid"><button onClick={() => go("Journey Management")}>Journey Management</button><button onClick={() => go("Booking Management")}>Booking Management</button></div>
        </> : <div className="empty"><h3>Management access required</h3><p>Sign in with an operator or admin account.</p><button className="signup" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button></div>}
      </main>}

      {page === "Journey Management" && <main className="innerPage"><span className="sectionTag">OPERATOR PORTAL</span><h1>Journey Management</h1><p className="muted">Add and manage journeys assigned to your account.</p>
        {authUser && ["operator", "admin"].includes(authUser.role) ? <>
          <form className="dashboardPanel" onSubmit={addJourney}><h2>Add New Journey</h2>
            <label className="formLabel">Transport company<input required maxLength="120" value={newCompany} onChange={(event) => setNewCompany(event.target.value)} placeholder="Company name" /></label>
            <label className="formLabel">Transport type<select value={newTransport} onChange={(event) => setNewTransport(event.target.value)}><option>Bus</option><option>Train</option><option>Flight</option></select></label>
            <label className="formLabel">Departure city<input required value={newFrom} onChange={(event) => setNewFrom(event.target.value)} /></label>
            <label className="formLabel">Destination city<input required value={newTo} onChange={(event) => setNewTo(event.target.value)} /></label>
            <label className="formLabel">Departure date and time<input required type="datetime-local" value={newDeparture} onChange={(event) => setNewDeparture(event.target.value)} /></label>
            <label className="formLabel">Arrival date and time<input required type="datetime-local" value={newArrival} onChange={(event) => setNewArrival(event.target.value)} /></label>
            <label className="formLabel">Ticket price (PKR)<input required type="number" min="0.01" step="0.01" value={newPrice} onChange={(event) => setNewPrice(event.target.value)} /></label>
            <label className="formLabel">Total seats<input required type="number" min="1" step="1" value={newSeats} onChange={(event) => setNewSeats(event.target.value)} /></label>
            <button className="signup" disabled={loading}>Add journey</button>
          </form>
          <h2>Managed journeys ({managedJourneys.length})</h2>
          {managedJourneys.map((journey) => <div className="tripCard" key={journey.id}><div><strong>{journey.from} → {journey.to}</strong><small>{journey.company}</small></div><strong>{journey.type}</strong><select aria-label={`Status for ${journey.company}`} value={journey.status} disabled={journey.status !== "scheduled" || loading} onChange={(event) => changeJourneyStatus(journey, event.target.value)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select><button className="textButton" disabled={loading} onClick={() => deleteJourney(journey)}>Delete</button></div>)}
        </> : <div className="empty"><h3>Operator or admin access required</h3></div>}
      </main>}

      {page === "Booking Management" && <main className="innerPage"><span className="sectionTag">BOOKING MANAGEMENT</span><h1>Bookings</h1>{authUser && ["operator", "admin"].includes(authUser.role) ? bookings.map((booking) => <div className="tripCard" key={booking.id}><div><strong>{booking.bookingId}</strong><small>{booking.passengerName} · {booking.email}</small></div><div><strong>{booking.from} → {booking.to}</strong><small>{booking.company}</small></div><strong>{formatPrice(booking.price)}</strong><strong>{booking.status}</strong>{booking.status === "confirmed" && <button className="textButton" onClick={() => cancelBooking(booking)}>Cancel</button>}</div>) : <div className="empty"><h3>Management access required</h3></div>}</main>}

      {page === "User Management" && <main className="innerPage"><span className="sectionTag">ADMINISTRATION</span><h1>User Management</h1>{authUser?.role === "admin" ? users.map((managedUser) => <div className="tripCard" key={managedUser._id}><div><strong>{managedUser.fullName}</strong><small>{managedUser.email}</small></div><select aria-label={`Role for ${managedUser.email}`} value={managedUser.role} onChange={(event) => updateUserRole(managedUser._id, event.target.value)}><option value="customer">Customer</option><option value="operator">Operator</option><option value="admin">Admin</option></select><button className="textButton" onClick={() => deleteUser(managedUser._id)}>Delete</button></div>) : <div className="empty"><h3>Admin access required</h3></div>}</main>}

      <footer><a className="logo" onClick={() => go("Home")}><span>✦</span> TravelEase</a><p>Making every journey easier, one trip at a time.</p><span>© 2026 TravelEase. All rights reserved.</span></footer>
    </div>
  );
}

function DestinationCards({ onExplore }) {
  return <div className="destinationGrid">{destinations.map((destination, index) => <article className="destinationCard" key={destination}><div className="destinationImage"><img src={destinationImages[index]} alt={destination} /></div><div className="destinationInfo"><div><h3>{destination}</h3><p>Pakistan</p></div><button className="secondaryBtn" onClick={() => onExplore(destination)}>Explore →</button></div></article>)}</div>;
}

function DestinationSection({ onExplore }) {
  return <section className="destinations" id="destinations"><div className="sectionHeader"><div><span className="sectionTag">EXPLORE PAKISTAN</span><h2>Popular destinations</h2><p>Find inspiration for your next journey.</p></div></div><DestinationCards onExplore={onExplore} /></section>;
}
