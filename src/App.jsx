import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./services/api";
import "./App.css";

const ManagementPage = lazy(() => import("./pages/ManagementPage.jsx"));

const destinations = ["Islamabad", "Hunza Valley", "Skardu", "Karachi"];
const destinationImages = [
  "https://images.unsplash.com/photo-1597074866923-dc0589150358",
  "https://images.unsplash.com/photo-1599930113854-d6d7fd521f10",
  "https://images.unsplash.com/photo-1581791534721-e599df4417f7",
  "https://images.unsplash.com/photo-1570168007204-dfb528c6958f"
];
const heroImage = "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b";
const heroAvifImages = {
  480: "/images/travel-hero-480-59d6e0adb770.avif",
  768: "/images/travel-hero-768-68a137d32b71.avif",
  1100: "/images/travel-hero-1100-8e8ac0121c2f.avif",
  1440: "/images/travel-hero-1440-21e16e771796.avif"
};
const heroAvifImage = (width) => heroAvifImages[width] || heroAvifImages[1100];
const productionUrl = "https://travelease-lac.vercel.app/";

const pageMetadata = {
  Home: {
    title: "TravelEase | Bus, Train & Flight Booking in Pakistan",
    description: "Book bus, train and flight journeys across Pakistan with TravelEase. Search routes, compare schedules and manage your travel bookings online."
  },
  Destinations: {
    title: "Travel Destinations in Pakistan | TravelEase",
    description: "Explore TravelEase destinations including Islamabad, Hunza Valley, Skardu and Karachi, then find a journey to your destination."
  },
  "Search Results": {
    title: "Search Journeys | TravelEase",
    description: "Compare available bus, train and flight journeys by origin, destination and travel date with TravelEase."
  },
  "Journey Details": {
    title: "Journey Details | TravelEase",
    description: "Review journey operator, route, departure and arrival times, ticket price and available seats."
  },
  Booking: {
    title: "Booking Summary | TravelEase",
    description: "Review your selected journey and passenger details before completing your TravelEase booking."
  },
  Confirmation: {
    title: "Booking Confirmation | TravelEase",
    description: "View your TravelEase booking confirmation, booking reference and journey details."
  },
  "My Bookings": {
    title: "My Bookings | TravelEase",
    description: "View your TravelEase bookings, check their status and manage eligible cancellations."
  },
  Login: {
    title: "Log In | TravelEase",
    description: "Log in to TravelEase to access your travel bookings and account."
  },
  Register: {
    title: "Create an Account | TravelEase",
    description: "Create a TravelEase account to access journeys and manage your travel bookings."
  },
  Profile: {
    title: "Your Profile | TravelEase",
    description: "View and update your TravelEase account profile."
  },
  "Operator Dashboard": {
    title: "Operator Dashboard | TravelEase",
    description: "Manage operator journeys and review related bookings in TravelEase."
  },
  "Admin Dashboard": {
    title: "Admin Dashboard | TravelEase",
    description: "Review TravelEase platform activity and access administrative management."
  },
  "Journey Management": {
    title: "Journey Management | TravelEase",
    description: "Create and manage journeys assigned to your TravelEase operator account."
  },
  "Booking Management": {
    title: "Booking Management | TravelEase",
    description: "Review and manage bookings related to TravelEase journeys."
  },
  "User Management": {
    title: "User Management | TravelEase",
    description: "Manage TravelEase user accounts and account roles."
  },
  "Operator Management": {
    title: "Operator Management | TravelEase",
    description: "Manage TravelEase transport operator accounts and journey assignments."
  }
};

function optimizedImageUrl(image, width) {
  return `${image}?auto=format&fit=max&w=${width}&q=65`;
}

function pageFromLocation() {
  const routes = {
    destinations: "Destinations",
    "my-bookings": "My Bookings",
    "search-results": "Search Results",
    "journey-details": "Journey Details",
    booking: "Booking",
    confirmation: "Confirmation",
    login: "Login",
    register: "Register",
    profile: "Profile",
    operator: "Operator Dashboard",
    admin: "Admin Dashboard",
    "journey-management": "Journey Management",
    "booking-management": "Booking Management",
    "user-management": "User Management",
    "operator-management": "Operator Management"
  };
  return routes[new URLSearchParams(window.location.search).get("page")] || "Home";
}

function urlForPage(page) {
  const routes = {
    Destinations: "destinations",
    "My Bookings": "my-bookings",
    "Search Results": "search-results",
    "Journey Details": "journey-details",
    Booking: "booking",
    Confirmation: "confirmation",
    Login: "login",
    Register: "register",
    Profile: "profile",
    "Operator Dashboard": "operator",
    "Admin Dashboard": "admin",
    "Journey Management": "journey-management",
    "Booking Management": "booking-management",
    "User Management": "user-management",
    "Operator Management": "operator-management"
  };
  const route = routes[page];
  return route ? `/?page=${route}` : "/";
}

function dateTime(value, options = {}) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString(undefined, options);
}

function journeyTravelDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(parsed).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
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
    isDemo: booking.journeyIsDemo === true || booking.journey?.isDemo === true,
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
      <div><span className="sectionTag">{journey.type?.toUpperCase()}</span><h3>{journey.company}</h3>{journey.isDemo && <small className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</small>}<p>{journey.from} → {journey.to}</p></div>
      <div><strong>{journey.time}</strong><small>Departure · {dateTime(journey.departureDateTime, { dateStyle: "medium" })}</small></div>
      <div><strong>{journey.arrival}</strong><small>Arrival</small></div>
      <div><strong>{formatPrice(journey.price)}</strong><small>{journey.seats} seats available</small></div>
      {onSelect && <button className="signup" onClick={() => onSelect(journey)}>{action}</button>}
    </article>
  );
}

export default function App() {
  const [page, setPage] = useState(pageFromLocation);
  const [transport, setTransport] = useState("Bus");
  const [from, setFrom] = useState("Lahore");
  const [to, setTo] = useState("Islamabad");
  const [date, setDate] = useState("");
  const [journeys, setJourneys] = useState([]);
  const [managedJourneys, setManagedJourneys] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [operatorLoadError, setOperatorLoadError] = useState("");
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
  const [newTransport, setNewTransport] = useState("");
  const [newFrom, setNewFrom] = useState("");
  const [newTo, setNewTo] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newSeats, setNewSeats] = useState("");
  const [newAvailableSeats, setNewAvailableSeats] = useState("");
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
  const [authMode, setAuthMode] = useState(() => pageFromLocation() === "Register" ? "Register" : "Login");
  const socketRef = useRef(null);
  const bookingAttemptRef = useRef(null);
  const paymentAttemptKeyRef = useRef(null);
  const selectedJourneyIdRef = useRef(null);
  selectedJourneyIdRef.current = selected?.id || null;

  useEffect(() => {
    const metadata = pageMetadata[page] || pageMetadata.Home;
    document.title = metadata.title;

    const setMetaContent = (attribute, key, content) => {
      let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.setAttribute("content", content);
    };

    setMetaContent("name", "description", metadata.description);
    setMetaContent("property", "og:title", metadata.title);
    setMetaContent("property", "og:description", metadata.description);
    setMetaContent("property", "og:type", "website");
    setMetaContent("property", "og:image", optimizedImageUrl(heroImage, 1200));
    setMetaContent("property", "og:url", productionUrl);
    setMetaContent("name", "twitter:card", "summary_large_image");
    setMetaContent("name", "twitter:title", metadata.title);
    setMetaContent("name", "twitter:description", metadata.description);
    setMetaContent("name", "twitter:image", optimizedImageUrl(heroImage, 1200));

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = productionUrl;
  }, [page]);

  const go = (nextPage, { fromHistory = false } = {}) => {
    if (!fromHistory) {
      const nextUrl = urlForPage(nextPage);
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== nextUrl) window.history.pushState({ page: nextPage }, "", nextUrl);
    }
    if (nextPage === "Login" || nextPage === "Register") setAuthMode(nextPage);
    setPage(nextPage);
    setError("");
    window.scrollTo(0, 0);
  };

  const navigateFromLink = (event, nextPage) => {
    event.preventDefault();
    go(nextPage);
  };

  useEffect(() => {
    const restoreNavigation = () => go(pageFromLocation(), { fromHistory: true });
    window.addEventListener("popstate", restoreNavigation);
    return () => window.removeEventListener("popstate", restoreNavigation);
  }, []);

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
        if (page === "Journey Management") {
          const requests = [
            refreshManagedJourneys().catch((requestError) => {
              if (current) setRequestError(requestError);
            })
          ];

          if (authUser?.role === "admin") {
            setUsers([]);
            setOperatorLoadError("");
            requests.push(api.get("/users?role=operator&page=1&limit=100")
              .then((result) => {
                if (current) setUsers(result.users || []);
              })
              .catch(() => {
                if (current) {
                  setUsers([]);
                  setOperatorLoadError("Unable to load operators. Check your connection and try again. Journey assignment is unavailable.");
                }
              }));
          }

          await Promise.all(requests);
          return;
        }
        if (page === "My Bookings" || page === "Booking Management") await refreshBookings();
        if (page === "Operator Dashboard") await refreshManagedJourneys();
        if (page === "Operator Dashboard") await refreshBookings();
        if (page === "Admin Dashboard" && authUser?.role === "admin") await refreshDashboard();
        if ((page === "User Management" || page === "Operator Management") && authUser?.role === "admin") {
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
    if (!token || !authReady || !authUser) return undefined;
    let current = true;
    let socket;
    let hasConnected = false;
    let handlers;
    import("./services/realtime.js").then(({ connectRealtime }) => {
      if (!current) return;
      socket = connectRealtime(token);
      socketRef.current = socket;
      const handleConnect = () => {
        if (hasConnected && selectedJourneyIdRef.current) {
          socket.emit("journey:subscribe", selectedJourneyIdRef.current);
        }
        hasConnected = true;
      };
      const handleConnectError = () => setNotice("Live updates are temporarily unavailable.");
      const handleAvailability = (update) => {
        const applyAvailability = (journey) => journey.id === update.journeyId
          ? { ...journey, seats: update.availableSeats, availableSeats: update.availableSeats, status: update.status }
          : journey;
        setJourneys((items) => items.map(applyAvailability));
        setManagedJourneys((items) => items.map(applyAvailability));
        setSelected((journey) => journey ? applyAvailability(journey) : journey);
      };
      const handleBookingStatus = (update) => {
        setBookings((items) => items.map((booking) => booking.id === update.bookingId
          ? { ...booking, status: update.status, paymentStatus: update.paymentStatus || booking.paymentStatus }
          : booking));
        setActiveBooking((booking) => booking?.id === update.bookingId
          ? { ...booking, status: update.status, paymentStatus: update.paymentStatus || booking.paymentStatus }
          : booking);
      };
      const handleBookingCreated = () => {
        setNotice("A new booking was created.");
        if (authUser?.role === "admin") refreshDashboard().catch(() => {});
        if (["admin", "operator"].includes(authUser?.role)) refreshBookings().catch(() => {});
      };
      handlers = { handleConnect, handleConnectError, handleAvailability, handleBookingStatus, handleBookingCreated };
      socket.on("connect", handleConnect);
      socket.on("connect_error", handleConnectError);
      socket.on("journey:availability", handleAvailability);
      socket.on("booking:status", handleBookingStatus);
      socket.on("booking:created", handleBookingCreated);
      if (selectedJourneyIdRef.current) socket.emit("journey:subscribe", selectedJourneyIdRef.current);
    }).catch(() => {
      if (current) setNotice("Live updates are temporarily unavailable.");
    });
    return () => {
      current = false;
      if (!socket) return;
      socket.off("connect", handlers.handleConnect);
      socket.off("connect_error", handlers.handleConnectError);
      socket.off("journey:availability", handlers.handleAvailability);
      socket.off("booking:status", handlers.handleBookingStatus);
      socket.off("booking:created", handlers.handleBookingCreated);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [token, authReady, authUser?.role, Boolean(authUser)]);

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
    (!date || journeyTravelDate(journey.departureDateTime) === date)
  ), [journeys, transport, from, to, date]);

  const commonDestination = transport === "Bus" ? "Islamabad" : "Karachi";
  const commonRouteAlreadySelected = from.trim().toLowerCase() === "lahore" &&
    to.trim().toLowerCase() === commonDestination.toLowerCase();

  async function searchJourneys(type = transport, origin = from, destination = to, travelDate = date) {
    if (!origin.trim() || !destination.trim()) {
      setError("Please enter both departure and destination cities.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ transportType: type, origin, destination, status: "scheduled", limit: "100" });
      if (travelDate) query.set("travelDate", travelDate);
      const rows = await api.get(`/journeys?${query.toString()}`);
      setJourneys(rows.map(journeyFromApi));
      setTransport(type);
      setFrom(origin);
      setTo(destination);
      setDate(travelDate);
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
    const bookingId = activeBooking.id;
    const currentAttempt = paymentAttemptKeyRef.current;
    const attempt = currentAttempt?.bookingId === bookingId && currentAttempt?.testOutcome === paymentOutcome
      ? currentAttempt
      : { bookingId, testOutcome: paymentOutcome, key: crypto.randomUUID() };
    paymentAttemptKeyRef.current = attempt;
    try {
      const result = await api.post("/payments/sandbox", {
        bookingId,
        paymentMethod: "sandbox_card",
        testOutcome: paymentOutcome
      }, {
        headers: { "Idempotency-Key": attempt.key }
      });
      setLastPayment(result.payment);
      const updatedBooking = bookingFromApi(result.booking);
      setActiveBooking(updatedBooking);
      setBookings((items) => items.map((item) => item.id === updatedBooking.id ? updatedBooking : item));
      setNotice(result.message);
      if (paymentAttemptKeyRef.current === attempt) paymentAttemptKeyRef.current = null;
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
        totalSeats: Number(newSeats),
        availableSeats: Number(newAvailableSeats)
      });
      await refreshManagedJourneys();
      setNewFrom("");
      setNewTo("");
      setNewDeparture("");
      setNewArrival("");
      setNewTransport("");
      setNewPrice("");
      setNewSeats("");
      setNewAvailableSeats("");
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

  async function updateJourney(journeyId, updates) {
    setLoading(true);
    try {
      await api.put(`/journeys/${journeyId}`, updates);
      await refreshManagedJourneys();
      setNotice("Journey details updated.");
    } catch (requestError) {
      setRequestError(requestError);
      throw requestError;
    } finally {
      setLoading(false);
    }
  }

  async function assignJourney(journeyId, operatorId) {
    setLoading(true);
    try {
      await api.patch(`/journeys/${journeyId}/operator`, { operatorId: operatorId || null });
      await refreshManagedJourneys();
      setNotice(operatorId ? "Journey assigned to operator." : "Journey unassigned.");
    } catch (requestError) {
      setRequestError(requestError);
      throw requestError;
    } finally {
      setLoading(false);
    }
  }

  async function createOperator(account) {
    setLoading(true);
    try {
      const result = await api.post("/users/operators", account);
      setUsers((items) => [result.user, ...items.filter((item) => item._id !== result.user._id)]);
      setNotice("Operator account created.");
      return result.user;
    } catch (requestError) {
      setRequestError(requestError);
      throw requestError;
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

  const nav = [
    { label: "Home", page: "Home", href: urlForPage("Home") },
    { label: "Destinations", page: "Destinations", href: urlForPage("Destinations") },
    { label: "My Bookings", page: "My Bookings", href: urlForPage("My Bookings") }
  ];

  return (
    <div className="app">
      <nav className="navbar">
        <a className="logo" href={urlForPage("Home")} onClick={(event) => navigateFromLink(event, "Home")}><span>✦</span> TravelEase</a>
        <div className="navlinks">
          {nav.map((item) => <a key={item.page} href={item.href} onClick={(event) => navigateFromLink(event, item.page)}>{item.label}</a>)}
          {authUser && ["operator", "admin"].includes(authUser.role) && <a href={urlForPage("Operator Dashboard")} onClick={(event) => navigateFromLink(event, "Operator Dashboard")}>Operator</a>}
          {authUser?.role === "admin" && <a href={urlForPage("Admin Dashboard")} onClick={(event) => navigateFromLink(event, "Admin Dashboard")}>Admin</a>}
        </div>
        <div className="navactions">
          {authUser ? <>
            <button className="login" onClick={() => go("Profile")}>{authUser.fullName}</button>
            <button className="signup" onClick={logout} disabled={loading}>Log out</button>
          </> : <>
            <button className="login" onClick={() => go("Login")}>Log in</button>
            <button className="signup" onClick={() => go("Register")}>Sign Up ↗</button>
          </>}
        </div>
      </nav>

      {(notice || error) && <div className={error ? "appNotice errorNotice" : "appNotice"} role={error ? "alert" : "status"}>
        <span>{error || notice}</span><button onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss message">×</button>
      </div>}
      {loading && <div className="loadingBar" role="status" aria-live="polite" aria-label="Loading" />}

      {page === "Home" && <main>
        <section className="hero" id="home">
          <div className="heroContent">
            <div className="eyebrow">✦ YOUR JOURNEY, OUR PRIORITY</div>
            <h1>Explore the world.<br/><span>Travel with ease.</span></h1>
            <p>Discover amazing destinations and book your bus, train or flight tickets — all in one place.</p>
            <div className="heroButtons"><button className="primaryBtn" onClick={() => searchJourneys()}>Explore journeys →</button><a className="secondaryBtn" href="#destinations">Discover places</a></div>
            <div className="heroStats"><div><strong>3+</strong><small>Transport options</small></div><div><strong>Easy</strong><small>Booking experience</small></div><div><strong>24/7</strong><small>Access anywhere</small></div></div>
          </div>
          <div className="heroImage"><picture><source type="image/avif" srcSet={[480, 768, 1100, 1440].map((width) => heroAvifImage(width) + " " + width + "w").join(", ")} sizes="(max-width: 620px) 90vw, (max-width: 900px) 45vw, 43vw"/><img src={optimizedImageUrl(heroImage, 1100)} srcSet={[480, 768, 1100, 1440].map((width) => `${optimizedImageUrl(heroImage, width)} ${width}w`).join(", ")} sizes="(max-width: 620px) 90vw, (max-width: 900px) 45vw, 43vw" fetchPriority="high" decoding="async" alt="Mountain travel destination"/></picture><div className="imageBadge">✦ <div><strong>Find your next adventure</strong><small>Every journey starts somewhere.</small></div></div></div>
        </section>
        <section className="searchSection">
          <div className="searchHeading"><div><span className="sectionTag">PLAN YOUR TRIP</span><h2>Where would you like to go?</h2></div></div>
          <div className="searchBox">
            <div className="transportTabs">{["Bus", "Train", "Flight"].map((item) => <button key={item} type="button" aria-pressed={transport === item} className={transport === item ? "tab active" : "tab"} onClick={() => setTransport(item)}>{item}</button>)}</div>
            <div className="searchFields">
              <label><span>FROM</span><div className="field"><input value={from} onChange={(event) => setFrom(event.target.value)} /></div></label>
              <button className="swap" type="button" aria-label="Swap origin and destination" onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
              <label><span>TO</span><div className="field"><input value={to} onChange={(event) => setTo(event.target.value)} /></div></label>
              <label><span>TRAVEL DATE</span><div className="field"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div></label>
              <button className="searchBtn" onClick={() => searchJourneys()}>Search journeys →</button>
            </div>
          </div>
        </section>
        <DestinationSection onExplore={(destination) => searchJourneys(transport, from, destination)} />
      </main>}

      {page === "Destinations" && <main className="innerPage"><span className="sectionTag">EXPLORE PAKISTAN</span><h1>Popular destinations</h1><p className="muted">Choose a destination to start planning your journey.</p><DestinationCards prioritizeFirstImage onExplore={(destination) => searchJourneys(transport, "Lahore", destination)} /></main>}

      {page === "Search Results" && <main className="innerPage">
        <span className="sectionTag">YOUR JOURNEY</span><h1>Available journeys</h1><p className="muted">{transport} travel · {from} to {to}{date ? ` · ${date}` : ""}</p>
        <div className="transportTabs">{["Bus", "Train", "Flight"].map((item) => <button key={item} type="button" aria-pressed={transport === item} className={transport === item ? "tab active" : "tab"} onClick={() => searchJourneys(item)}>{item}</button>)}</div>
        {results.length ? results.map((journey) => <JourneyCard key={journey.id} journey={journey} onSelect={(item) => { setSelected(item); setPassengers(1); go("Journey Details"); }} />) : <div className="empty"><h3>No journeys found</h3><p>No journeys are currently available for this search. Try another route or check back later.</p>{date ? <button className="signup" onClick={() => searchJourneys(transport, from, to, "")}>Search without travel date</button> : !commonRouteAlreadySelected && <button className="signup" onClick={() => searchJourneys(transport, "Lahore", commonDestination, "")}>Search a common route</button>}</div>}
      </main>}

      {page === "Journey Details" && selected && <main className="innerPage">
        <span className="sectionTag">JOURNEY DETAILS</span><h1>{selected.company}</h1>{selected.isDemo && <p className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</p>}
        <div className="tripCard"><div><strong>{selected.from}</strong><small>{selected.time}</small></div><div>────────→</div><div><strong>{selected.to}</strong><small>{selected.arrival}</small></div><div><strong>{formatPrice(selected.price)}</strong><small>{selected.type}</small></div></div>
        <h2>Choose passenger count</h2><div className="seatGrid">{Array.from({ length: Math.min(20, selected.seats) }, (_, index) => index + 1).map((count) => <button key={count} type="button" aria-pressed={passengers === count} className={`seat ${passengers === count ? "chosen" : ""}`} onClick={() => setPassengers(count)}>{count}</button>)}</div>
        <p className="muted">Each selection reserves that many seats. Specific seat numbers are not assigned by this system.</p>
        <button className="signup" onClick={() => authUser?.role === "customer" ? go("Booking") : (setNotice("Sign in with a customer account to book."), setAuthMode("Login"), go("Login"))}>Continue to booking →</button>
      </main>}

      {page === "Booking" && <main className="innerPage"><span className="sectionTag">BOOK YOUR TRIP</span><h1>Booking summary</h1>
        {selected && <div className="tripCard"><div><strong>{selected.company}</strong>{selected.isDemo && <small className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</small>}<small>{selected.from} → {selected.to}</small></div><div><strong>{passengers} passenger{passengers === 1 ? "" : "s"}</strong></div><div><strong>{formatPrice(selected.price * passengers)}</strong></div></div>}
        <form onSubmit={createBooking}>
          <label className="formLabel">Passenger full name<input required maxLength="120" value={passengerName} onChange={(event) => setPassengerName(event.target.value)} placeholder="Enter passenger name" /></label>
          <label className="formLabel">Passenger email<input required type="email" value={passengerEmail} onChange={(event) => setPassengerEmail(event.target.value)} placeholder="Enter passenger email" /></label>
          <button className="signup" disabled={loading || !selected}>{loading ? "Saving…" : "Confirm booking"}</button>
        </form>
        <p className="muted">The booking is saved to your account. No payment is processed unless you choose the explicitly labeled sandbox simulation.</p>
      </main>}

      {page === "Confirmation" && activeBooking && <main className="innerPage confirmation"><div className="successIcon">✓</div><span className="sectionTag">BOOKING SAVED</span><h1>Your journey is reserved</h1><p>Booking reference: <strong>{activeBooking.bookingId}</strong> · Status: {activeBooking.status}</p>
        <div className="tripCard"><div><strong>{activeBooking.company}</strong>{activeBooking.isDemo && <small className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</small>}<small>{activeBooking.from} → {activeBooking.to}</small></div><div><strong>{activeBooking.passengers} passenger{activeBooking.passengers === 1 ? "" : "s"}</strong><small>{activeBooking.date}</small></div><div><strong>{formatPrice(activeBooking.price)}</strong><small>Booking total</small></div></div>
        <div className="sandboxPanel"><span className="sectionTag">TEST ONLY</span><p>This simulates a payment result. It does not contact a payment provider or move money.</p>{lastPayment && <strong>Sandbox payment: {lastPayment.status}</strong>}{activeBooking.paymentStatus === "test_succeeded" ? <p>Sandbox payment status: {activeBooking.paymentStatus}</p> : <><label className="formLabel">Sandbox outcome<select value={paymentOutcome} onChange={(event) => setPaymentOutcome(event.target.value)}><option value="approved">Test approved</option><option value="declined">Test declined</option></select></label><button className="secondaryBtn" disabled={loading} onClick={runSandboxPayment}>Run sandbox payment</button></>}</div>
        <button className="signup" onClick={() => go("My Bookings")}>View my bookings</button>
      </main>}

      {page === "My Bookings" && <main className="innerPage"><span className="sectionTag">YOUR TRAVEL</span><h1>My Bookings</h1>
        {!authUser ? <div className="empty"><h3>Sign in to view your bookings</h3><button className="signup" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button></div> : bookings.length === 0 ? <div className="empty"><h3>No bookings yet</h3><p>Your saved bookings will appear here.</p><button className="signup" onClick={() => go("Home")}>Find a journey</button></div> : bookings.map((booking) => <div className="tripCard" key={booking.id}><div><strong>{booking.company}</strong>{booking.isDemo && <small className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</small>}<small>{booking.from} → {booking.to}</small></div><div><strong>{booking.passengers} passenger{booking.passengers === 1 ? "" : "s"}</strong><small>{booking.date}</small></div><div><strong>{formatPrice(booking.price)}</strong><small>{booking.bookingId}</small></div><div><strong className={`bookingStatus ${booking.status}`}>{booking.status}</strong><small>Payment status: {booking.paymentStatus || "unpaid"}</small></div>{booking.status === "confirmed" && <button className="textButton" disabled={loading} onClick={() => cancelBooking(booking)}>Cancel booking</button>}</div>)}
      </main>}

      {(page === "Login" || page === "Register") && <main className="innerPage authPage"><span className="sectionTag">WELCOME TO TRAVELEASE</span><h1>{authMode === "Login" ? "Welcome back" : "Create your account"}</h1><p className="muted">Access your journeys and manage your travel.</p>
        <form onSubmit={submitAuth}>
          {authMode === "Register" && <label className="formLabel">Full name<input required maxLength="120" value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Your name" /></label>}
          <label className="formLabel">Email address<input required type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" /></label>
          <label className="formLabel">Password<input required minLength="8" maxLength="72" type="password" autoComplete={authMode === "Login" ? "current-password" : "new-password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="Enter password" /></label>
          <button className="signup" disabled={loading}>{loading ? "Please wait…" : authMode === "Login" ? "Log in" : "Create account"}</button>
        </form>
        <p className="muted">Authentication is provided by the TravelEase API.</p><button className="textButton" onClick={() => go(authMode === "Login" ? "Register" : "Login")}>{authMode === "Login" ? "Create an account" : "Already registered? Log in"}</button>
      </main>}

      {page === "Profile" && authUser && <main className="innerPage authPage"><span className="sectionTag">YOUR ACCOUNT</span><h1>Profile</h1><p className="muted">Signed in as {authUser.email} · {authUser.role}</p>
        <form onSubmit={saveProfile}><label className="formLabel">Full name<input required value={profileName} onChange={(event) => setProfileName(event.target.value)} /></label><label className="formLabel">Phone<input value={profilePhone} onChange={(event) => setProfilePhone(event.target.value)} /></label><button className="signup" disabled={loading}>Save profile</button></form>
        <h2>Change password</h2><form onSubmit={changePassword}><label className="formLabel">Current password<input required type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label className="formLabel">New password<input required minLength="8" maxLength="72" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label><button className="secondaryBtn" disabled={loading}>Change password</button></form>
      </main>}

      {["Operator Dashboard", "Admin Dashboard", "Journey Management", "Booking Management", "User Management", "Operator Management"].includes(page) && <Suspense fallback={<main className="innerPage muted" role="status" aria-live="polite">Loading management tools…</main>}>
        <ManagementPage
          page={page} authUser={authUser} dashboard={dashboard} managedJourneys={managedJourneys} operatorLoadError={operatorLoadError}
          bookings={bookings} users={users} formatPrice={formatPrice} go={go} setAuthMode={setAuthMode}
          setNotice={setNotice} addJourney={addJourney} loading={loading} newCompany={newCompany}
          setNewCompany={setNewCompany} newTransport={newTransport} setNewTransport={setNewTransport}
          newFrom={newFrom} setNewFrom={setNewFrom} newTo={newTo} setNewTo={setNewTo}
          newDeparture={newDeparture} setNewDeparture={setNewDeparture} newArrival={newArrival}
          setNewArrival={setNewArrival} newPrice={newPrice} setNewPrice={setNewPrice}
          newSeats={newSeats} setNewSeats={setNewSeats} newAvailableSeats={newAvailableSeats}
          setNewAvailableSeats={setNewAvailableSeats} changeJourneyStatus={changeJourneyStatus}
          updateJourney={updateJourney} assignJourney={assignJourney} createOperator={createOperator} deleteJourney={deleteJourney}
          cancelBooking={cancelBooking} updateUserRole={updateUserRole}
          deleteUser={deleteUser}
        />
      </Suspense>}
      <footer><a className="logo" href="/" onClick={(event) => navigateFromLink(event, "Home", "/")}><span>✦</span> TravelEase</a><p>Making every journey easier, one trip at a time.</p><span>© 2026 TravelEase. All rights reserved.</span></footer>
    </div>
  );
}

function DestinationCards({ onExplore, prioritizeFirstImage = false }) {
  return <div className="destinationGrid">{destinations.map((destination, index) => <article className="destinationCard" key={destination}><div className="destinationImage"><img src={optimizedImageUrl(destinationImages[index], 700)} srcSet={[360, 540, 700, 900].map((width) => `${optimizedImageUrl(destinationImages[index], width)} ${width}w`).join(", ")} sizes="(max-width: 620px) 90vw, (max-width: 900px) 29vw, 27vw" loading={prioritizeFirstImage && index === 0 ? "eager" : "lazy"} fetchPriority={prioritizeFirstImage && index === 0 ? "high" : "auto"} decoding="async" alt={destination} /></div><div className="destinationInfo"><div><h3>{destination}</h3><p>Pakistan</p></div><button className="secondaryBtn" type="button" aria-label={`Explore ${destination}`} onClick={() => onExplore(destination)}>Explore →</button></div></article>)}</div>;
}

function DestinationSection({ onExplore }) {
  return <section className="destinations" id="destinations"><div className="sectionHeader"><div><span className="sectionTag">EXPLORE PAKISTAN</span><h2>Popular destinations</h2><p>Find inspiration for your next journey.</p></div></div><DestinationCards onExplore={onExplore} /></section>;
}
