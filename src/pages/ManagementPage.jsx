import { useMemo, useState } from "react";
import "./ManagementPage.css";

const pageSize = 8;

function localDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formForJourney(journey) {
  return {
    company: journey.company || "",
    transportType: journey.type || journey.transportType || "Bus",
    origin: journey.from || journey.origin || "",
    destination: journey.to || journey.destination || "",
    departureDateTime: localDateTime(journey.departureDateTime),
    arrivalDateTime: localDateTime(journey.arrivalDateTime),
    ticketPrice: String(journey.price ?? journey.ticketPrice ?? ""),
    totalSeats: String(journey.totalSeats ?? "")
  };
}

function DashboardNav({ page, authUser, go }) {
  const links = authUser?.role === "admin"
    ? [["Admin Dashboard", "Overview", "▦"], ["Journey Management", "Journeys", "↗"], ["Operator Management", "Operators", "◎"], ["User Management", "Users", "♙"], ["Booking Management", "Bookings", "▤"]]
    : [["Operator Dashboard", "Overview", "▦"], ["Journey Management", "My journeys", "↗"], ["Booking Management", "Bookings", "▤"]];
  return <aside className="managementSidebar" aria-label="Management navigation">
    <div className="managementIdentity"><span className="managementAvatar">{authUser?.fullName?.slice(0, 1)?.toUpperCase() || "T"}</span><div><strong>{authUser?.fullName || "TravelEase"}</strong><small>{authUser?.role === "admin" ? "Administrator" : "Transport operator"}</small></div></div>
    <nav>{links.map(([target, label, icon]) => <button key={target} type="button" className={page === target ? "managementNavLink active" : "managementNavLink"} aria-current={page === target ? "page" : undefined} onClick={() => go(target)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
    <div className="managementNavFooter"><span className="statusDot" /> Secure management workspace</div>
  </aside>;
}

function Field({ label, ...props }) {
  return <label className="managementField">{label}<input {...props} /></label>;
}

export default function ManagementPage({
  page, authUser, dashboard, managedJourneys, bookings, users, operatorLoadError, formatPrice, go,
  setAuthMode, addJourney, loading, newCompany, setNewCompany, newTransport,
  setNewTransport, newFrom, setNewFrom, newTo, setNewTo, newDeparture,
  setNewDeparture, newArrival, setNewArrival, newPrice, setNewPrice, newSeats,
  setNewSeats, newAvailableSeats, setNewAvailableSeats, changeJourneyStatus, updateJourney, assignJourney, createOperator, deleteJourney,
  cancelBooking, updateUserRole, deleteUser
}) {
  const isAdmin = authUser?.role === "admin";
  const canManage = isAdmin || authUser?.role === "operator";
  const [journeySearch, setJourneySearch] = useState("");
  const [journeyStatus, setJourneyStatus] = useState("all");
  const [journeyType, setJourneyType] = useState("all");
  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatus, setBookingStatus] = useState("all");
  const [userSearch, setUserSearch] = useState("");
  const [userRole, setUserRole] = useState("all");
  const [listPage, setListPage] = useState(1);
  const [editingJourney, setEditingJourney] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [operatorForm, setOperatorForm] = useState({ fullName: "", email: "", password: "", phone: "" });

  const filteredJourneys = useMemo(() => managedJourneys.filter((journey) => {
    const term = journeySearch.trim().toLowerCase();
    const matchesText = !term || [journey.company, journey.from, journey.to, journey.operator?.fullName].some((value) => String(value || "").toLowerCase().includes(term));
    return matchesText && (journeyStatus === "all" || journey.status === journeyStatus) && (journeyType === "all" || journey.type === journeyType);
  }), [managedJourneys, journeySearch, journeyStatus, journeyType]);
  const filteredBookings = useMemo(() => bookings.filter((booking) => {
    const term = bookingSearch.trim().toLowerCase();
    const matchesText = !term || [booking.bookingId, booking.passengerName, booking.email, booking.from, booking.to].some((value) => String(value || "").toLowerCase().includes(term));
    return matchesText && (bookingStatus === "all" || booking.status === bookingStatus);
  }), [bookings, bookingSearch, bookingStatus]);
  const filteredUsers = useMemo(() => users.filter((user) => {
    const matchesRole = page === "Operator Management" ? user.role === "operator" : userRole === "all" || user.role === userRole;
    const term = userSearch.trim().toLowerCase();
    return matchesRole && (!term || [user.fullName, user.email, user.phone].some((value) => String(value || "").toLowerCase().includes(term)));
  }), [users, page, userRole, userSearch]);
  const rows = page === "Journey Management" ? filteredJourneys : page === "Booking Management" ? filteredBookings : filteredUsers;
  const maxPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const visibleRows = rows.slice((listPage - 1) * pageSize, listPage * pageSize);
  const filterWithReset = (setter) => (event) => { setter(event.target.value); setListPage(1); };
  const saveEdit = async (event) => {
    event.preventDefault();
    if (!editingJourney || !editForm) return;
    try {
      await updateJourney(editingJourney.id, {
        ...editForm,
        departureDateTime: new Date(editForm.departureDateTime).toISOString(),
        arrivalDateTime: new Date(editForm.arrivalDateTime).toISOString(),
        ticketPrice: Number(editForm.ticketPrice),
        totalSeats: Number(editForm.totalSeats)
      });
      setEditingJourney(null);
      setEditForm(null);
    } catch { /* The shared application alert displays API errors. */ }
  };
  const saveOperator = async (event) => {
    event.preventDefault();
    try {
      await createOperator(operatorForm);
      setOperatorForm({ fullName: "", email: "", password: "", phone: "" });
    } catch { /* The shared application alert displays API errors. */ }
  };

  return <main className="managementLayout">
    {authUser && canManage && <DashboardNav page={page} authUser={authUser} go={go} />}
    <section className="managementContent">
      {!authUser && <div className="managementEmpty"><span className="managementEyebrow">TRAVELEASE MANAGEMENT</span><h1>Sign in to continue</h1><p>Use an approved Operator or Admin account to access management tools.</p><button className="signup" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button></div>}

      {authUser && page === "Admin Dashboard" && (isAdmin ? <>
        <header className="managementHeader"><div><span className="managementEyebrow">PLATFORM OVERVIEW</span><h1>Admin dashboard</h1><p>Monitor TravelEase operations, accounts and booking activity.</p></div><span className="managementRoleBadge">Administrator</span></header>
        <div className="managementMetrics">{[
          ["Users", dashboard?.totals?.users ?? "—", "All registered accounts", "♙"],
          ["Operators", dashboard?.totals?.operators ?? "—", "Transport partners", "◎"],
          ["Journeys", dashboard?.totals?.journeys ?? "—", "Across all operators", "↗"],
          ["Bookings", dashboard?.totals?.bookings ?? "—", "Customer reservations", "▤"],
          ["Sandbox revenue", formatPrice(dashboard?.revenue?.sandbox ?? 0), "Simulated payments only", "◉"]
        ].map(([label, value, detail, icon]) => <article className="managementMetric" key={label}><span className="managementMetricIcon" aria-hidden="true">{icon}</span><small>{label}</small><strong>{value}</strong><span>{detail}</span></article>)}</div>
        <section className="managementPanel"><div className="managementPanelHeading"><div><span className="managementEyebrow">LATEST ACTIVITY</span><h2>Recent bookings</h2></div><button className="managementTextAction" onClick={() => go("Booking Management")}>View all bookings →</button></div>
          {dashboard?.recentBookings?.length ? <div className="managementTableScroll"><table className="managementTable"><thead><tr><th scope="col">Reference</th><th scope="col">Customer</th><th scope="col">Route</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>{dashboard.recentBookings.map((booking) => <tr key={booking._id}><td className="tablePrimary">{booking.bookingReference}</td><td>{booking.customer?.fullName || booking.passengerName}</td><td>{booking.from} → {booking.to}</td><td>{formatPrice(booking.totalPrice)}</td><td><span className={"statusPill " + booking.status}>{booking.status}</span></td></tr>)}</tbody></table></div> : <div className="managementEmpty compact"><strong>No bookings yet</strong><p>Recent customer bookings will appear here.</p></div>}
        </section><p className="managementFootnote">{dashboard?.revenue?.note || "Financial totals are loaded from the TravelEase API."}</p>
      </> : <AccessDenied page="Admin Dashboard" />)}

      {authUser && page === "Operator Dashboard" && (canManage ? <>
        <header className="managementHeader"><div><span className="managementEyebrow">OPERATOR WORKSPACE</span><h1>Operator dashboard</h1><p>Track your assigned journeys, seats and customer bookings.</p></div><span className="managementRoleBadge">{isAdmin ? "Administrator" : "Operator"}</span></header>
        <div className="managementMetrics operatorMetrics">{[
          ["Assigned journeys", managedJourneys.length, "Journeys in your workspace", "↗"],
          ["Scheduled", managedJourneys.filter((journey) => journey.status === "scheduled").length, "Ready for customer search", "◷"],
          ["Available seats", managedJourneys.reduce((sum, journey) => sum + Number(journey.seats || 0), 0), "Across assigned journeys", "▦"],
          ["Bookings", bookings.length, "For your journeys", "▤"]
        ].map(([label, value, detail, icon]) => <article className="managementMetric" key={label}><span className="managementMetricIcon" aria-hidden="true">{icon}</span><small>{label}</small><strong>{value}</strong><span>{detail}</span></article>)}</div>
        <section className="managementPanel"><div className="managementPanelHeading"><div><span className="managementEyebrow">YOUR OPERATIONS</span><h2>Upcoming journeys</h2></div><button className="signup compactButton" onClick={() => go("Journey Management")}>Manage journeys</button></div>
          {managedJourneys.some((journey) => journey.status === "scheduled") ? <div className="managementTableScroll"><table className="managementTable"><thead><tr><th scope="col">Transport</th><th scope="col">Route</th><th scope="col">Departure</th><th scope="col">Seats</th><th scope="col">Status</th></tr></thead><tbody>{managedJourneys.filter((journey) => journey.status === "scheduled").slice(0, 5).map((journey) => <tr key={journey.id}><td className="tablePrimary">{journey.company}<small>{journey.isDemo && <span className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</span>}</small><small>{journey.type}</small></td><td>{journey.from} → {journey.to}</td><td>{journey.departureDateTime ? new Date(journey.departureDateTime).toLocaleString() : journey.time}</td><td>{journey.seats} / {journey.totalSeats}</td><td><span className="statusPill scheduled">Scheduled</span></td></tr>)}</tbody></table></div> : <div className="managementEmpty compact"><strong>No scheduled journeys</strong><p>Add a journey to manage your transport schedule.</p><button className="managementTextAction" onClick={() => go("Journey Management")}>Open journey management →</button></div>}
        </section>
      </> : <AccessDenied page="Operator Dashboard" />)}

      {authUser && page === "Journey Management" && (canManage ? <>
        <header className="managementHeader"><div><span className="managementEyebrow">{isAdmin ? "PLATFORM OPERATIONS" : "OPERATOR WORKSPACE"}</span><h1>Journey management</h1><p>{isAdmin ? "Create, assign and maintain journeys across TravelEase." : "Create and manage journeys assigned to your Operator account."}</p></div><span className="managementCount">{managedJourneys.length} journeys</span></header>
        {isAdmin && operatorLoadError && <p className="appNotice errorNotice" role="alert">{operatorLoadError}</p>}
        <details className="managementPanel journeyCreatePanel"><summary><span><b>+</b> Add a new journey</span><small>Enter transport and schedule details</small></summary>
          <form className="managementFormGrid" onSubmit={addJourney}>
            <label className="managementField">Transport company<input required maxLength="120" value={newCompany} onChange={(event) => setNewCompany(event.target.value)} placeholder="Company name" /></label>
            <label className="managementField">Transport type<select required value={newTransport} onChange={(event) => setNewTransport(event.target.value)}><option value="">Select transport type</option><option>Bus</option><option>Train</option><option>Flight</option></select></label>
            <label className="managementField">Origin<input required maxLength="120" value={newFrom} onChange={(event) => setNewFrom(event.target.value)} placeholder="Departure city" /></label>
            <label className="managementField">Destination<input required maxLength="120" value={newTo} onChange={(event) => setNewTo(event.target.value)} placeholder="Arrival city" /></label>
            <label className="managementField">Departure date and time<input required type="datetime-local" value={newDeparture} onChange={(event) => setNewDeparture(event.target.value)} /></label>
            <label className="managementField">Arrival date and time<input required type="datetime-local" value={newArrival} onChange={(event) => setNewArrival(event.target.value)} /></label>
            <label className="managementField">Fare (PKR)<input required type="number" min="0.01" step="0.01" value={newPrice} onChange={(event) => setNewPrice(event.target.value)} /></label>
            <label className="managementField">Total seats<input required type="number" min="1" step="1" value={newSeats} onChange={(event) => { const nextSeats = event.target.value; if (newAvailableSeats === newSeats || Number(newAvailableSeats) > Number(nextSeats)) setNewAvailableSeats(nextSeats); setNewSeats(nextSeats); }} /></label>
            <label className="managementField">Available seats at listing<input required type="number" min="0" max={newSeats} step="1" value={newAvailableSeats} onChange={(event) => setNewAvailableSeats(event.target.value)} /><small>Enter the real remaining seat inventory supplied by the operator.</small></label>
            <div className="managementFormActions"><span>New journeys are saved with scheduled status. Inventory is reserved and restored by booking/cancellation.</span><button className="signup" disabled={loading}>{loading ? "Saving…" : "Save journey"}</button></div>
          </form>
        </details>
        <section className="managementPanel"><div className="managementPanelHeading"><div><span className="managementEyebrow">SCHEDULE</span><h2>All journeys</h2></div></div>
          <div className="managementFilters"><label className="managementSearch"><span className="srOnly">Search journeys</span><input type="search" placeholder="Search company, city or operator" value={journeySearch} onChange={filterWithReset(setJourneySearch)} /></label><label className="srOnly" htmlFor="journey-type-filter">Transport type</label><select id="journey-type-filter" value={journeyType} onChange={filterWithReset(setJourneyType)}><option value="all">All transport</option><option>Bus</option><option>Train</option><option>Flight</option></select><label className="srOnly" htmlFor="journey-status-filter">Journey status</label><select id="journey-status-filter" value={journeyStatus} onChange={filterWithReset(setJourneyStatus)}><option value="all">All statuses</option><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></div>\n+          {visibleRows.length ? <div className="managementRecordList">{visibleRows.map((journey) => <article className="managementJourney" key={journey.id}>
            <div className="managementJourneySummary"><div className="journeyTypeIcon" aria-hidden="true">{journey.type === "Flight" ? "✈" : journey.type === "Train" ? "▰" : "▣"}</div><div className="journeyRoute"><strong>{journey.from} <span>→</span> {journey.to}</strong><small>{journey.company} · {journey.type}</small>{journey.isDemo && <small className="demoSampleLabel">DEMO / ACADEMIC SAMPLE</small>}{journey.operator?.fullName && <small>Operator: {journey.operator.fullName}</small>}</div><div className="journeyMeta"><small>Departure</small><strong>{journey.departureDateTime ? new Date(journey.departureDateTime).toLocaleString() : journey.time}</strong></div><div className="journeyMeta"><small>Fare · seats</small><strong>{formatPrice(journey.price)} · {journey.seats}/{journey.totalSeats}</strong></div><span className={"statusPill " + journey.status}>{journey.status}</span></div>
            <div className="managementJourneyActions">
              {isAdmin && <label className="assignmentControl">Assigned operator<select aria-label={"Operator assignment for " + journey.company} value={journey.operator?._id || journey.operator || ""} disabled={loading || journey.status !== "scheduled"} onChange={async (event) => { try { await assignJourney(journey.id, event.target.value); } catch { /* Shared API alert handles failures. */ } }}><option value="">Unassigned</option>{users.filter((user) => user.role === "operator").map((user) => <option key={user._id} value={user._id}>{user.fullName} · {user.email}</option>)}</select></label>}
              <label className="journeyStatusControl">Update status<select aria-label={"Status for " + journey.company} value={journey.status} disabled={loading || journey.status !== "scheduled"} onChange={(event) => changeJourneyStatus(journey, event.target.value)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></label>
              {journey.status === "scheduled" && <button className="managementTextAction" disabled={loading} onClick={() => { setEditingJourney(journey); setEditForm(formForJourney(journey)); }}>Edit details</button>}
              <button className="managementDangerAction" disabled={loading} onClick={() => deleteJourney(journey)}>Delete</button>
            </div>
            {editingJourney?.id === journey.id && <form className="managementEditForm" onSubmit={saveEdit}><div className="managementPanelHeading"><div><span className="managementEyebrow">EDIT JOURNEY</span><h3>{journey.company}</h3></div><button type="button" className="managementTextAction" onClick={() => { setEditingJourney(null); setEditForm(null); }}>Close</button></div><div className="managementFormGrid">
              <Field label="Transport company" maxLength="120" required value={editForm.company} onChange={(event) => setEditForm({ ...editForm, company: event.target.value })} />
              <label className="managementField">Transport type<select value={editForm.transportType} onChange={(event) => setEditForm({ ...editForm, transportType: event.target.value })}><option>Bus</option><option>Train</option><option>Flight</option></select></label>
              <Field label="Origin" maxLength="120" required value={editForm.origin} onChange={(event) => setEditForm({ ...editForm, origin: event.target.value })} />
              <Field label="Destination" maxLength="120" required value={editForm.destination} onChange={(event) => setEditForm({ ...editForm, destination: event.target.value })} />
              <Field label="Departure" type="datetime-local" required value={editForm.departureDateTime} onChange={(event) => setEditForm({ ...editForm, departureDateTime: event.target.value })} />
              <Field label="Arrival" type="datetime-local" required value={editForm.arrivalDateTime} onChange={(event) => setEditForm({ ...editForm, arrivalDateTime: event.target.value })} />
              <Field label="Fare (PKR)" type="number" min="0.01" step="0.01" required value={editForm.ticketPrice} onChange={(event) => setEditForm({ ...editForm, ticketPrice: event.target.value })} />
              <Field label="Total seats" type="number" min="1" step="1" required value={editForm.totalSeats} onChange={(event) => setEditForm({ ...editForm, totalSeats: event.target.value })} />
            </div><div className="managementFormActions"><span>Seat totals cannot be reduced below already-booked seats.</span><button className="signup" disabled={loading}>Save changes</button></div></form>}
          </article>)}</div> : <div className="managementEmpty compact"><strong>No journeys match these filters</strong><p>Change your search or add a journey to this workspace.</p></div>}
          <Pagination page={listPage} maxPages={maxPages} setPage={setListPage} count={rows.length} />
        </section>
      </> : <AccessDenied page="Journey Management" />)}

      {authUser && page === "Booking Management" && (canManage ? <>
        <header className="managementHeader"><div><span className="managementEyebrow">CUSTOMER RESERVATIONS</span><h1>Booking management</h1><p>{isAdmin ? "Review booking activity across all TravelEase journeys." : "Review bookings associated with your assigned journeys."}</p></div><span className="managementCount">{bookings.length} bookings</span></header>
        <section className="managementPanel"><div className="managementFilters"><label className="managementSearch"><span className="srOnly">Search bookings</span><input type="search" placeholder="Search reference, customer or route" value={bookingSearch} onChange={filterWithReset(setBookingSearch)} /></label><label className="srOnly" htmlFor="booking-status-filter">Booking status</label><select id="booking-status-filter" value={bookingStatus} onChange={filterWithReset(setBookingStatus)}><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></div>
          {visibleRows.length ? <div className="managementTableScroll"><table className="managementTable"><thead><tr><th scope="col">Reference</th><th scope="col">Customer</th><th scope="col">Journey</th><th scope="col">Travel date</th><th scope="col">Passengers</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col">Action</th></tr></thead><tbody>{visibleRows.map((booking) => <tr key={booking.id}><td className="tablePrimary">{booking.bookingId}</td><td>{booking.passengerName}<small>{booking.email}</small></td><td>{booking.company}<small>{booking.from} → {booking.to}</small></td><td>{booking.date}</td><td>{booking.passengers}</td><td>{formatPrice(booking.price)}</td><td><span className={"statusPill " + booking.status}>{booking.status}</span></td><td><span className={"statusPill " + booking.paymentStatus}>{booking.paymentStatus}</span></td><td>{booking.status === "confirmed" && <button className="managementDangerAction" disabled={loading} onClick={() => cancelBooking(booking)}>Cancel</button>}</td></tr>)}</tbody></table></div> : <div className="managementEmpty compact"><strong>No bookings match these filters</strong><p>Bookings appear here when a customer reserves an available journey.</p></div>}
          <Pagination page={listPage} maxPages={maxPages} setPage={setListPage} count={rows.length} />
        </section>
      </> : <AccessDenied page="Booking Management" />)}

      {authUser && (page === "User Management" || page === "Operator Management") && (isAdmin ? <>
        <header className="managementHeader"><div><span className="managementEyebrow">ACCOUNT ADMINISTRATION</span><h1>{page === "Operator Management" ? "Transport operators" : "User management"}</h1><p>{page === "Operator Management" ? "Manage approved operator accounts and platform access." : "Review registered accounts and assign Customer or Operator access."}</p></div><span className="managementCount">{page === "Operator Management" ? users.filter((user) => user.role === "operator").length : users.length} accounts</span></header>
        <section className="managementPanel">{page === "Operator Management" && <form className="operatorCreateForm" onSubmit={saveOperator}><div><span className="managementEyebrow">NEW TRANSPORT PARTNER</span><h2>Register an operator</h2><p>Create an Operator-only account. Public sign-up remains Customer-only.</p></div><div className="managementFormGrid"><Field label="Full name" required maxLength="120" value={operatorForm.fullName} onChange={(event) => setOperatorForm({ ...operatorForm, fullName: event.target.value })} /><Field label="Email address" required type="email" maxLength="254" value={operatorForm.email} onChange={(event) => setOperatorForm({ ...operatorForm, email: event.target.value })} /><Field label="Temporary password (12+ characters)" required type="password" minLength="12" maxLength="72" autoComplete="new-password" value={operatorForm.password} onChange={(event) => setOperatorForm({ ...operatorForm, password: event.target.value })} /><Field label="Phone (optional)" value={operatorForm.phone} onChange={(event) => setOperatorForm({ ...operatorForm, phone: event.target.value })} /><div className="managementFormActions"><span>Share the temporary password securely and ask the operator to change it.</span><button className="signup" disabled={loading}>{loading ? "Creating…" : "Create operator"}</button></div></div></form>}<div className="managementFilters"><label className="managementSearch"><span className="srOnly">Search accounts</span><input type="search" placeholder="Search name, email or phone" value={userSearch} onChange={filterWithReset(setUserSearch)} /></label>{page !== "Operator Management" && <><label className="srOnly" htmlFor="user-role-filter">Account role</label><select id="user-role-filter" value={userRole} onChange={filterWithReset(setUserRole)}><option value="all">All roles</option><option value="customer">Customers</option><option value="operator">Operators</option><option value="admin">Admins</option></select></>}</div>
          {visibleRows.length ? <div className="managementTableScroll"><table className="managementTable"><thead><tr><th scope="col">Account</th><th scope="col">Contact</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Actions</th></tr></thead><tbody>{visibleRows.map((user) => <tr key={user._id}><td className="tablePrimary">{user.fullName}</td><td>{user.email}<small>{user.phone || "No phone provided"}</small></td><td><span className={"rolePill " + user.role}>{user.role}</span></td><td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}</td><td><div className="tableActions"><label className="srOnly" htmlFor={"role-" + user._id}>Change role for {user.email}</label><select id={"role-" + user._id} aria-label={"Role for " + user.email} value={user.role} disabled={loading} onChange={(event) => updateUserRole(user._id, event.target.value)}><option value="customer">Customer</option><option value="operator">Operator</option><option value="admin">Admin</option></select><button className="managementDangerAction" disabled={loading || user._id === authUser.id || Boolean(user.role === "operator" && managedJourneys.some((journey) => String(journey.operator?._id || journey.operator || "") === String(user._id)))} title={user.role === "operator" ? "Operators with assigned journeys must be reassigned first" : "Delete account"} onClick={() => deleteUser(user._id)}>Delete</button></div></td></tr>)}</tbody></table></div> : <div className="managementEmpty compact"><strong>No accounts found</strong><p>Adjust the search or role filter to see matching accounts.</p></div>}
          <Pagination page={listPage} maxPages={maxPages} setPage={setListPage} count={rows.length} />
        </section><p className="managementFootnote">Public registration creates Customer accounts only. Promote existing accounts to Operator here; initial Admin provisioning uses the secure server CLI.</p>
      </> : <AccessDenied page="User Management" />)}
    </section>
  </main>;
}

function Pagination({ page, maxPages, setPage, count }) {
  if (count <= pageSize) return null;
  return <div className="managementPagination"><span>{count} records · page {page} of {maxPages}</span><div><button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button disabled={page >= maxPages} onClick={() => setPage(page + 1)}>Next</button></div></div>;
}

function AccessDenied({ page }) {
  return <div className="managementEmpty"><span className="managementEyebrow">ACCESS RESTRICTED</span><h1>{page}</h1><p>Your account does not have permission to view this management area.</p></div>;
}
