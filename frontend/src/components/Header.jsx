export default function Header({ title }) {
  return (
    <header>
        <h1 id="page-title">{title}</h1>
        <div className="header-icons">
            <i className="fa-regular fa-bell"></i>
            <div className="profile-pic"></div>
            <i className="fa-solid fa-gear"></i>
        </div>
    </header>
  );
}