export default function ManagementPage({
  page,
  authUser,
  dashboard,
  managedJourneys,
  bookings,
  users,
  formatPrice,
  go,
  setAuthMode,
  setNotice,
  addJourney,
  loading,
  newCompany,
  setNewCompany,
  newTransport,
  setNewTransport,
  newFrom,
  setNewFrom,
  newTo,
  setNewTo,
  newDeparture,
  setNewDeparture,
  newArrival,
  setNewArrival,
  newPrice,
  setNewPrice,
  newSeats,
  setNewSeats,
  changeJourneyStatus,
  deleteJourney,
  cancelBooking,
  updateUserRole,
  deleteUser
}) {
  return <main className="innerPage">
    {page === "Operator Dashboard" || page === "Admin Dashboard" ? <>
      <span className="sectionTag">TRAVELEASE MANAGEMENT</span><h1>{page}</h1><p className="muted">Monitor journeys, bookings and platform performance.</p>
      {page === "Admin Dashboard" && authUser?.role === "admin" ? <>
        <div className="dashboardGrid">{[["Total Journeys", dashboard?.totals?.journeys ?? "—"], ["Total Bookings", dashboard?.totals?.bookings ?? "—"], ["Registered Users", dashboard?.totals?.users ?? "—"], ["Sandbox Revenue", formatPrice(dashboard?.revenue?.sandbox ?? 0)]].map(([label, value]) => <div className="metric" key={label}><small>{label}</small><h2>{value}</h2></div>)}</div>
        <div className="dashboardPanel"><div className="panelHeading"><div><span className="sectionTag">OVERVIEW</span><h2>Recent bookings</h2></div><span className="demoLabel">LIVE DATA</span></div><div className="tableScroll"><table className="dashboardTable"><thead><tr><th scope="col">Reference</th><th scope="col">Customer</th><th scope="col">Journey</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>{(dashboard?.recentBookings || []).map((booking) => <tr key={booking._id}><td>{booking.bookingReference}</td><td>{booking.customer?.fullName || booking.passengerName}</td><td>{booking.from} → {booking.to}</td><td>{formatPrice(booking.totalPrice)}</td><td>{booking.status}</td></tr>)}</tbody></table></div></div>
        <div className="managementGrid"><button onClick={() => go("Journey Management")}>Journey Management</button><button onClick={() => go("Booking Management")}>Booking Management</button><button onClick={() => go("User Management")}>User Management</button></div>
        <p className="muted">{dashboard?.revenue?.note || "Dashboard values are loaded from the API."}</p>
      </> : page === "Operator Dashboard" && authUser && ["operator", "admin"].includes(authUser.role) ? <>
        <div className="dashboardGrid">{[["Managed Journeys", managedJourneys.length], ["Bookings", bookings.length], ["Scheduled", managedJourneys.filter((item) => item.status === "scheduled").length], ["Seats Available", managedJourneys.reduce((sum, item) => sum + item.seats, 0)]].map(([label, value]) => <div className="metric" key={label}><small>{label}</small><h2>{value}</h2></div>)}</div>
        <div className="managementGrid"><button onClick={() => go("Journey Management")}>Journey Management</button><button onClick={() => go("Booking Management")}>Booking Management</button></div>
      </> : <div className="empty"><h3>{page === "Admin Dashboard" ? "Admin access required" : "Management access required"}</h3><p>{authUser ? "This dashboard is not available to your account." : "Sign in with an operator or admin account."}</p>{!authUser && <button className="signup" onClick={() => { setAuthMode("Login"); go("Login"); }}>Log in</button>}</div>}
    </> : page === "Journey Management" ? <>
      <span className="sectionTag">OPERATOR PORTAL</span><h1>Journey Management</h1><p className="muted">Add and manage journeys assigned to your account.</p>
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
    </> : page === "Booking Management" ? <>
      <span className="sectionTag">BOOKING MANAGEMENT</span><h1>Bookings</h1>{authUser && ["operator", "admin"].includes(authUser.role) ? bookings.map((booking) => <div className="tripCard" key={booking.id}><div><strong>{booking.bookingId}</strong><small>{booking.passengerName} · {booking.email}</small></div><div><strong>{booking.from} → {booking.to}</strong><small>{booking.company}</small></div><strong>{formatPrice(booking.price)}</strong><strong>{booking.status}</strong>{booking.status === "confirmed" && <button className="textButton" onClick={() => cancelBooking(booking)}>Cancel</button>}</div>) : <div className="empty"><h3>Management access required</h3></div>}
    </> : <>
      <span className="sectionTag">ADMINISTRATION</span><h1>User Management</h1>{authUser?.role === "admin" ? users.map((managedUser) => <div className="tripCard" key={managedUser._id}><div><strong>{managedUser.fullName}</strong><small>{managedUser.email}</small></div><select aria-label={`Role for ${managedUser.email}`} value={managedUser.role} onChange={(event) => updateUserRole(managedUser._id, event.target.value)}><option value="customer">Customer</option><option value="operator">Operator</option><option value="admin">Admin</option></select><button className="textButton" onClick={() => deleteUser(managedUser._id)}>Delete</button></div>) : <div className="empty"><h3>Admin access required</h3></div>}
    </>}
  </main>;
}
