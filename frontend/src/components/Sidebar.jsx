import { NavLink } from 'react-router-dom';

export default function Sidebar() {
  return (
    <aside className="sidebar">
        <div className="logo">
            <i className="fa-solid fa-tooth"></i>
            My Implant Passport
        </div>

        <div className="search-box">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input type="text" placeholder="Recherche..." />
        </div>

        <ul className="nav-links">
            <li>
                <NavLink to="/" className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <i className="fa-solid fa-house"></i> Accueil
                </NavLink>
            </li>
            <li>
                <NavLink to="/patients" className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <i className="fa-solid fa-user-group"></i> Patients
                </NavLink>
            </li>
            <li>
                <NavLink to="/biomateriaux" className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <i className="fa-solid fa-box"></i> Biomatériaux
                </NavLink>
            </li>
            <li>
                <NavLink to="/tracabilite" className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <i className="fa-solid fa-qrcode"></i> Traçabilité
                </NavLink>
            </li>
        </ul>
    </aside>
  );
}