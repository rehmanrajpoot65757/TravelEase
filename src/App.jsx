import { useState } from "react";
import "./App.css";

const trips = [
  { id: 1, company: "Daewoo Express", type: "Bus", from: "Lahore", to: "Islamabad", time: "08:00 AM", arrival: "01:00 PM", price: 2800, seats: 18 },
  { id: 2, company: "Faisal Movers", type: "Bus", from: "Lahore", to: "Islamabad", time: "10:30 AM", arrival: "03:30 PM", price: 2500, seats: 12 },
  { id: 3, company: "Green Line", type: "Train", from: "Lahore", to: "Karachi", time: "06:00 PM", arrival: "10:00 AM", price: 4500, seats: 25 },
  { id: 4, company: "Pakistan International", type: "Flight", from: "Lahore", to: "Karachi", time: "09:00 AM", arrival: "10:45 AM", price: 18500, seats: 8 }
];

export default function App() {
  const [page, setPage] = useState("Home");
  const [transport, setTransport] = useState("Bus");
  const [from, setFrom] = useState("Lahore");
  const [to, setTo] = useState("Islamabad");
  const [date, setDate] = useState("");
  const [selected, setSelected] = useState(null);
  const [seat, setSeat] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [user, setUser] = useState("");
  const [email, setEmail] = useState("");
  const [journeyList, setJourneyList] = useState(trips);
const [newFrom, setNewFrom] = useState("");
const [newTo, setNewTo] = useState("");
  const [newCompany, setNewCompany] = useState("TravelEase Operator");
  const [newPrice, setNewPrice] = useState("2500");

  const go = (p) => { setPage(p); window.scrollTo(0, 0); };
  const search = () => {
    if (!from.trim() || !to.trim()) {
      alert("Please enter both departure and destination cities.");
      return;
    }
    go("Search Results");
  };
  const results = journeyList.filter(t => t.type === transport && t.from.toLowerCase().includes(from.toLowerCase()) && t.to.toLowerCase().includes(to.toLowerCase()));

  const book = () => {
    if (!selected || !seat) return alert("Please select a journey and seat first.");
    if (!user.trim() || !email.trim()) return alert("Enter passenger name and email.");
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!validEmail) return alert("Please enter a valid email address.");
    setBookings([...bookings, {
      ...selected,
      seat,
      passenger: user.trim(),
      email: email.trim(),
      date: date || "Demo date",
      status: "Confirmed",
      bookingId: "TE" + Date.now().toString().slice(-6)
    }]);
    go("Confirmation");
  };

  const nav = ["Home", "Destinations", "My Bookings"];
  const destinations = ["Islamabad", "Hunza Valley", "Skardu", "Karachi"];

  return (
    <div className="app">
      <nav className="navbar">
        <a className="logo" onClick={() => go("Home")}><span>✦</span> TravelEase</a>
        <div className="navlinks">
          {nav.map(n => <a key={n} onClick={() => go(n)}>{n}</a>)}
          <a onClick={() => go("Operator Dashboard")}>Operator</a>
          <a onClick={() => go("Admin Dashboard")}>Admin</a>
        </div>
        <div className="navactions">
          <button className="login" onClick={() => go("Login")}>Log in</button>
          <button className="signup" onClick={() => go("Register")}>Sign Up ↗</button>
        </div>
      </nav>

      {page === "Home" && <>
        <section className="hero" id="home">
          <div className="heroContent">
            <div className="eyebrow">✦ YOUR JOURNEY, OUR PRIORITY</div>
            <h1>Explore the world.<br/><span>Travel with ease.</span></h1>
            <p>Discover amazing destinations and book your bus, train or flight tickets — all in one place.</p>
            <div className="heroButtons"><button className="primaryBtn" onClick={() => go("Search Results")}>Explore journeys →</button><a className="secondaryBtn" href="#destinations">Discover places</a></div>
            <div className="heroStats"><div><strong>3+</strong><small>Transport options</small></div><div><strong>Easy</strong><small>Booking experience</small></div><div><strong>24/7</strong><small>Access anywhere</small></div></div>
          </div>
          <div className="heroImage"><img src="https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1100" alt="Mountains"/><div className="imageBadge">✦ <div><strong>Find your next adventure</strong><small>Every journey starts somewhere.</small></div></div></div>
        </section>
        <section className="searchSection">
          <div className="searchHeading"><div><span className="sectionTag">PLAN YOUR TRIP</span><h2>Where would you like to go?</h2></div></div>
          <div className="searchBox">
            <div className="transportTabs">{["Bus","Train","Flight"].map(t => <button key={t} className={transport === t ? "tab active" : "tab"} onClick={() => setTransport(t)}>{t}</button>)}</div>
            <div className="searchFields">
              <label><span>FROM</span><div className="field"><input value={from} onChange={e=>setFrom(e.target.value)}/></div></label>
              <button className="swap" onClick={()=>{setFrom(to);setTo(from)}}>⇄</button>
              <label><span>TO</span><div className="field"><input value={to} onChange={e=>setTo(e.target.value)}/></div></label>
              <label><span>TRAVEL DATE</span><div className="field"><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div></label>
              <button className="searchBtn" onClick={search}>Search journeys →</button>
            </div>
          </div>
        </section>
        <section className="destinations" id="destinations">
          <div className="sectionHeader"><div><span className="sectionTag">EXPLORE PAKISTAN</span><h2>Popular destinations</h2><p>Find inspiration for your next journey.</p></div></div>
          <div className="destinationGrid">{destinations.map((d,i)=><article className="destinationCard" key={d}><div className="destinationImage"><img src={["https://images.unsplash.com/photo-1597074866923-dc0589150358?w=700","https://images.unsplash.com/photo-1599930113854-d6d7fd521f10?w=700","https://images.unsplash.com/photo-1581791534721-e599df4417f7?w=700","https://images.unsplash.com/photo-1570168007204-dfb528c6958f?w=700"][i]} alt={d}/></div><div className="destinationInfo"><div><h3>{d}</h3><p>⌖ Pakistan</p></div><button className="secondaryBtn" onClick={()=>{setTo(d);go("Search Results")}}>Explore →</button></div></article>)}</div>
        </section>
      </>}

      {page === "Destinations" && <main className="innerPage">
        <span className="sectionTag">EXPLORE PAKISTAN</span><h1>Popular destinations</h1><p className="muted">Choose a destination to start planning your journey.</p>
        <div className="destinationGrid">{destinations.map((d,i)=><article className="destinationCard" key={d}><div className="destinationImage"><img src={["https://images.unsplash.com/photo-1597074866923-dc0589150358?w=700","https://images.unsplash.com/photo-1599930113854-d6d7fd521f10?w=700","https://images.unsplash.com/photo-1581791534721-e599df4417f7?w=700","https://images.unsplash.com/photo-1570168007204-dfb528c6958f?w=700"][i]} alt={d}/></div><div className="destinationInfo"><h3>{d}</h3><button className="secondaryBtn" onClick={()=>{setTo(d);setFrom("Lahore");go("Search Results")}}>Explore →</button></div></article>)}</div>
      </main>}

      {page === "Search Results" && <main className="innerPage">
        <span className="sectionTag">YOUR JOURNEY</span><h1>Available journeys</h1><p className="muted">{transport} travel · {from} to {to}</p>
        <div className="transportTabs">{["Bus","Train","Flight"].map(t=><button key={t} className={transport===t?"tab active":"tab"} onClick={()=>setTransport(t)}>{t}</button>)}</div>
        {results.length ? results.map(t=><article className="tripCard" key={t.id}><div><span className="sectionTag">{t.type.toUpperCase()}</span><h3>{t.company}</h3><p>{t.from} → {t.to}</p></div><div><strong>{t.time}</strong><small>Departure</small></div><div><strong>{t.arrival}</strong><small>Arrival</small></div><div><strong>Rs. {t.price.toLocaleString()}</strong><small>{t.seats} seats available</small></div><button className="signup" onClick={()=>{setSelected(t);setSeat(null);go("Journey Details")}}>View journey</button></article>) : <div className="empty"><h3>No demo journeys found</h3><p>Try Lahore to Islamabad for Bus or Lahore to Karachi for Train/Flight.</p><button className="signup" onClick={()=>{setFrom("Lahore");setTo(transport==="Bus"?"Islamabad":"Karachi")}}>Try sample route</button></div>}
      </main>}

      {page === "Journey Details" && selected && <main className="innerPage"><span className="sectionTag">JOURNEY DETAILS</span><h1>{selected.company}</h1><div className="tripCard"><div><strong>{selected.from}</strong><small>{selected.time}</small></div><div>────────→</div><div><strong>{selected.to}</strong><small>{selected.arrival}</small></div><div><strong>Rs. {selected.price.toLocaleString()}</strong><small>{selected.type}</small></div></div><h2>Select your seat</h2><div className="seatGrid">{Array.from({length:20},(_,i)=><button key={i} className={"seat "+(seat===i+1?"chosen":"")} onClick={()=>setSeat(i+1)}>{i+1}</button>)}</div><p className="muted">Demo seat selection. Actual seat availability requires backend integration.</p><button className="signup" onClick={()=>seat?go("Booking"):alert("Please select a seat.")}>Continue to booking →</button></main>}

      {page === "Booking" && <main className="innerPage"><span className="sectionTag">BOOK YOUR TRIP</span><h1>Booking summary</h1>{selected && <div className="tripCard"><div><strong>{selected.company}</strong><small>{selected.from} → {selected.to}</small></div><div><strong>Seat {seat}</strong></div><div><strong>Rs. {selected.price.toLocaleString()}</strong></div></div>}<label className="formLabel">Passenger full name<input value={user} onChange={e=>setUser(e.target.value)} placeholder="Enter your name"/></label><label className="formLabel">Email address<input value={email} onChange={e=>setEmail(e.target.value)} placeholder="Enter your email"/></label><button className="signup" onClick={()=>{if(!user||!email)return alert("Enter passenger name and email.");book()}}>Confirm demo booking →</button><p className="muted">Demo only. No real payment is collected.</p></main>}

      {page === "Confirmation" && <main className="innerPage confirmation"><div className="successIcon">✓</div><span className="sectionTag">BOOKING CREATED</span><h1>Your journey is reserved!</h1><p>This is a frontend demonstration. No real ticket has been issued.</p>{bookings.slice(-1).map(b=><div className="tripCard" key={b.bookingId}><div><strong>{b.company}</strong><small>{b.from} → {b.to}</small></div><div><strong>Seat {b.seat}</strong><small>{b.date}</small></div><div><strong>{b.bookingId}</strong><small>Demo reference</small></div></div>)}<button className="signup" onClick={()=>go("My Bookings")}>View my bookings</button></main>}

      {page === "My Bookings" && <main className="innerPage"><span className="sectionTag">YOUR TRAVEL</span><h1>My Bookings</h1>{bookings.length===0?<div className="empty"><h3>No bookings yet</h3><p>Your demo bookings will appear here.</p><button className="signup" onClick={()=>go("Home")}>Find a journey</button></div>:bookings.map(b=><div className="tripCard" key={b.bookingId}><div><strong>{b.company}</strong><small>{b.from} → {b.to}</small></div><div><strong>Seat {b.seat}</strong></div><div><strong>Rs. {b.price.toLocaleString()}</strong></div><div><strong>{b.bookingId}</strong></div></div>)}</main>}

      {(page==="Login"||page==="Register") && <main className="innerPage authPage"><span className="sectionTag">WELCOME TO TRAVELEASE</span><h1>{page==="Login"?"Welcome back":"Create your account"}</h1><p className="muted">Access your journeys and manage your travel.</p><label className="formLabel">Email address<input placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="formLabel">Password<input type="password" placeholder="Enter password"/></label>{page==="Register"&&<label className="formLabel">Full name<input placeholder="Your name" value={user} onChange={e=>setUser(e.target.value)}/></label>}<button className="signup" onClick={()=>alert("Demo interface only. Authentication will be implemented with the backend.")}>{page==="Login"?"Log in":"Create account"}</button><p className="muted">Demo interface — backend authentication not connected.</p><button className="textButton" onClick={()=>go(page==="Login"?"Register":"Login")}>{page==="Login"?"Create an account":"Already registered? Log in"}</button></main>}

      
{(page==="Operator Dashboard"||page==="Admin Dashboard") && (
  <main className="innerPage">
    <span className="sectionTag">TRAVELEASE MANAGEMENT</span>
    <h1>{page}</h1>
    <p className="muted">Monitor journeys, bookings and platform performance.</p>

    <div className="dashboardGrid">
      {[
        ["Total Journeys","124","+12% this month","✈"],
        ["Total Bookings","1,856","+18% this month","▣"],
        ["Registered Users","2,430","+9% this month","◎"],
        ["Total Revenue","Rs. 8.5M","+15% this month","↗"]
      ].map(item=>(
        <div className="metric" key={item[0]}>
          <span className="metricIcon">{item[3]}</span>
          <small>{item[0]}</small>
          <h2>{item[1]}</h2>
          <span className="metricGrowth">{item[2]}</span>
        </div>
      ))}
    </div>

    <div className="dashboardPanel">
      <div className="panelHeading">
        <div><span className="sectionTag">OVERVIEW</span><h2>Recent bookings</h2></div>
        <span className="demoLabel">DEMO DATA</span>
      </div>
      <div className="tableScroll">
        <table className="dashboardTable">
          <thead><tr><th>Booking ID</th><th>Customer</th><th>Journey</th><th>Transport</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            {[
              ["TE10241","Ali Ahmed","Lahore → Islamabad","Bus","Rs. 2,800","Confirmed"],
              ["TE10242","Sara Khan","Lahore → Karachi","Flight","Rs. 18,500","Confirmed"],
              ["TE10243","Usman Malik","Lahore → Karachi","Train","Rs. 4,500","Pending"],
              ["TE10244","Ayesha Noor","Lahore → Islamabad","Bus","Rs. 2,500","Confirmed"]
            ].map(row=><tr key={row[0]}>{row.map((v,i)=><td key={i}>{i===5?<span className={v==="Confirmed"?"statusConfirmed":"statusPending"}>{v}</span>:v}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </div>

    <div className="dashboardPanel">
      <div className="panelHeading"><div><span className="sectionTag">QUICK ACCESS</span><h2>Management tools</h2></div></div>
      <div className="managementGrid">
        <div onClick={() => go("Journey Management")} role="button" tabIndex={0}>
  <span>✈</span>
  <h3>Journey Management</h3>
  <p>Add and manage transport journeys.</p>
</div>
        <div><span>▣</span><h3>Booking Management</h3><p>Review and monitor customer bookings.</p></div>
        <div><span>♙</span><h3>User Management</h3><p>Manage customers and operator accounts.</p></div>
        <div><span>◈</span><h3>Reports & Analytics</h3><p>Review platform performance and reports.</p></div>
      </div>
    </div>
    <p className="muted">All dashboard figures and records are illustrative sample data. Backend integration is pending.</p>
  </main>
)}

{page === "Journey Management" && (
  <main className="innerPage">
    <span className="sectionTag">OPERATOR PORTAL</span>
    <h1>Journey Management</h1>
    <p className="muted">Add and manage transport journeys.</p>

    <div className="dashboardPanel">
      <h2>Add New Journey</h2>
      <label className="formLabel">
        Transport Company
        <input value={newCompany} onChange={(e) => setNewCompany(e.target.value)} placeholder="TravelEase Operator" />
      </label>
      <label className="formLabel">
        Ticket Price (PKR)
        <input type="number" min="1" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="2500" />
      </label>

      <label className="formLabel">
        Departure City
        <input
          value={newFrom}
          onChange={(e) => setNewFrom(e.target.value)}
          placeholder="Lahore"
        />
      </label>

      <label className="formLabel">
        Destination City
        <input
          value={newTo}
          onChange={(e) => setNewTo(e.target.value)}
          placeholder="Islamabad"
        />
      </label>

      <button
        className="signup"
        onClick={() => {
          if (!newFrom.trim() || !newTo.trim()) {
            alert("Please enter both cities.");
            return;
          }

          setJourneyList([
            ...journeyList,
            {
              id: Date.now(),
              company: "TravelEase Operator",
              type: "Bus",
              from: newFrom.trim(),
              to: newTo.trim(),
              time: "09:00 AM",
              arrival: "02:00 PM",
              price: 2500,
              seats: 20
            }
          ]);

          setNewFrom("");
          setNewTo("");
          alert("Demo journey added successfully!");
        }}
      >
        + Add Journey
      </button>
    </div>

    <h2>All Journeys ({journeyList.length})</h2>

    {journeyList.map((journey) => (
      <div className="tripCard" key={journey.id}>
        <div>
          <strong>{journey.from} → {journey.to}</strong>
          <small>{journey.company}</small>
        </div>

        <strong>{journey.type}</strong>

        <button
          className="textButton"
          onClick={() =>
            setJourneyList(
              journeyList.filter((item) => item.id !== journey.id)
            )
          }
        >
          Delete
        </button>
      </div>
    ))}

    <p className="muted">
      Demo feature. Journey records are not saved to a database yet.
    </p>
  </main>
)}

      <footer><a className="logo" onClick={()=>go("Home")}><span>✦</span> TravelEase</a><p>Making every journey easier, one trip at a time.</p><span>© 2026 TravelEase. All rights reserved.</span></footer>
    </div>
  );
}