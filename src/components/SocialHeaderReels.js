import React, { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { apiFeed } from "../services/api";
import { useExpireToken } from "../hooks/expireToken";
import { getVerifyToken } from "../ultils/verifyToken";
import { FaHeading } from "react-icons/fa6";

// Formata contagem de views igual ao Instagram:
// 999            -> "999"
// 1.000          -> "1K"
// 25.700         -> "25.7K"
// 213.000        -> "213K"
// 999.400        -> "999K"
// 999.500        -> "1M"    (evita "1000K")
// 1.100.000      -> "1.1M"
// 25.700.000     -> "25.7M"
// 213.000.000    -> "213M"
// 999.500.000    -> "1B"    (evita "1000M")
// 1.234.567.890  -> "1.2B"
// 25.700.000.000 -> "25.7B"
const formatViews = (value) => {
    const n = Number(value) || 0;
    if (!isFinite(n) || n <= 0) return '0';
    if (n < 1000) return String(Math.floor(n));

    // < 100 → 1 casa decimal (25.7K); >= 100 → inteiro (213K)
    const formatUnit = (val, suffix) => {
        if (val < 100) {
            return `${(Math.round(val * 10) / 10).toString().replace(/\.0$/, '')}${suffix}`;
        }
        return `${Math.round(val)}${suffix}`;
    };

    if (n < 1000000) {
        const k = n / 1000;
        if (k < 999.5) return formatUnit(k, 'K');
    }

    if (n < 1000000000) {
        const m = n / 1000000;
        if (m < 999.5) return formatUnit(m, 'M');
    }

    const b = n / 1000000000;
    return formatUnit(b, 'B');
};

export default function SocialHeaderReels({ user }) {
    useExpireToken();
    const [followersCount, setFollowersCount] = useState(null);
    const [followingCount, setFollowingCount] = useState(null);
    const [loading, setLoading] = useState(true);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef(null);

    useEffect(() => {
        let isMounted = true;
        async function fetchFollowersCount() {
            try {
                const userId = localStorage.getItem('user_id');
                const token = localStorage.getItem('login_token');
                const isValid = await getVerifyToken(token);
                if (!isValid) {
                    window.location.href = "/";
                    return;
                }
                const response = await apiFeed.get(`/followers/${userId}/1/5`, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });
                if (isMounted && response.data && typeof response.data.total === 'number') {
                    setFollowersCount(response.data.total);
                }
            } catch (error) {
                if (isMounted) console.error('Failed to fetch followers count', error);
            } finally {
                if (isMounted) setLoading(false);
            }
        }
        let isMountedFollowing = true;
        async function fetchFollowingCount() {
            try {
                const userId = localStorage.getItem('user_id');
                const token = localStorage.getItem('login_token');
                const isValid = await getVerifyToken(token);
                if (!isValid) {
                    window.location.href = "/";
                    return;
                }
                const response = await apiFeed.get(`/following/${userId}/1/5`, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });
                if (isMountedFollowing && response.data && typeof response.data.total === 'number') {
                    setFollowingCount(response.data.total);
                }
            } catch (error) {
                if (isMountedFollowing) console.error('Failed to fetch following count', error);
            } finally {
                if (isMountedFollowing) setLoading(false);
            }
        }
        if (isMounted && isMountedFollowing) {
            fetchFollowersCount();
            fetchFollowingCount();
        }
        return () => {
            isMounted = false;
            isMountedFollowing = false;
        };
    }, []);

    // Fechar o menu ao clicar fora dele
    useEffect(() => {
        function handleClickOutside(event) {
            if (menuRef.current && !menuRef.current.contains(event.target)) {
                setMenuOpen(false);
            }
        }

        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);

    return (
        <header
            className="reels-header"
            style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px",
                color: "#fff",
                position: "relative"
            }}
        >
            {/* Logo: H em cima (centro) e Media abaixo */}
            <Link to="/feed" style={{ color: "#fff", textDecoration: "none" }}>
                <h4
                    style={{
                        margin: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        lineHeight: 1.1
                    }}
                >
                    <FaHeading size={28} style={{ marginBottom: "2px" }} />
                    <span>Media</span>
                </h4>
            </Link>

            {/* Grupo da direita: itens agrupados e alinhados à direita */}
            <div style={{ display: "flex", alignItems: "center" }}>
                {/* Followers: número em cima, descritivo embaixo */}
                <Link
                    to="/followers"
                    style={{
                        color: "#fff",
                        textDecoration: "none",
                        marginRight: "20px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        lineHeight: 1.1
                    }}
                >
                    <h5 style={{ margin: 0 }}>
                        {loading ? "..." : `${formatViews(followersCount) ?? 0}`}
                    </h5>
                    <h5 style={{ margin: 0 }}>Followers</h5>
                </Link>

                {/* Following: número em cima, descritivo embaixo */}
                <Link
                    to="/following"
                    style={{
                        color: "#fff",
                        textDecoration: "none",
                        marginRight: "20px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        lineHeight: 1.1
                    }}
                >
                    <h5 style={{ margin: 0 }}>
                        {loading ? "..." : `${formatViews(followingCount) ?? 0}`}
                    </h5>
                    <h5 style={{ margin: 0 }}>Following</h5>
                </Link>

                {/* Menu de três pontos */}
                <div style={{ position: "relative" }} ref={menuRef}>
                    <button
                        onClick={() => setMenuOpen(!menuOpen)}
                        style={{
                            background: "none",
                            border: "none",
                            color: "#fff",
                            fontSize: "24px",
                            cursor: "pointer",
                            padding: "5px 10px",
                            display: "flex",
                            alignItems: "center"
                        }}
                    >
                        &#8942;
                    </button>

                    {/* Menu dropdown */}
                    {menuOpen && (
                        <div
                            style={{
                                position: "absolute",
                                right: 0,
                                top: "100%",
                                background: "#fff",
                                borderRadius: "4px",
                                boxShadow: "0 2px 10px rgba(0,0,0,0.1)",
                                minWidth: "150px",
                                zIndex: 1000,
                                padding: "10px 0"
                            }}
                        >
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    padding: "10px",
                                    borderBottom: "1px solid #eee"
                                }}
                            >
                                <img
                                    src={user.photo}
                                    alt="User"
                                    style={{
                                        width: "40px",
                                        height: "40px",
                                        borderRadius: "50%",
                                        marginRight: "10px",
                                        cursor: "pointer"
                                    }}
                                    onClick={() => {
                                        window.location.href = `/profile/${localStorage.getItem('user_id')}`;
                                    }}
                                />
                            </div>
                            <div style={{ padding: "10px" }}>
                                <Link
                                    to="/search"
                                    style={{
                                        color: "#007bff",
                                        textDecoration: "none",
                                        display: "block",
                                        padding: "8px 10px",
                                        borderRadius: "4px"
                                    }}
                                    onMouseOver={(e) => e.target.style.background = "#f0f0f0"}
                                    onMouseOut={(e) => e.target.style.background = "transparent"}
                                >
                                    Search
                                </Link>
                                <Link
                                    to="/edit-profile"
                                    style={{
                                        color: "#007bff",
                                        textDecoration: "none",
                                        display: "block",
                                        padding: "8px 10px",
                                        borderRadius: "4px"
                                    }}
                                    onMouseOver={(e) => e.target.style.background = "#f0f0f0"}
                                    onMouseOut={(e) => e.target.style.background = "transparent"}
                                >
                                    Edit
                                </Link>
                                <Link
                                    to="/verified"
                                    style={{
                                        color: "#007bff",
                                        textDecoration: "none",
                                        display: "block",
                                        padding: "8px 10px",
                                        borderRadius: "4px"
                                    }}
                                    onMouseOver={(e) => e.target.style.background = "#f0f0f0"}
                                    onMouseOut={(e) => e.target.style.background = "transparent"}
                                >
                                    Verified
                                </Link>
                                <Link
                                    to="/logout"
                                    style={{
                                        color: "#007bff",
                                        textDecoration: "none",
                                        display: "block",
                                        padding: "8px 10px",
                                        borderRadius: "4px"
                                    }}
                                    onMouseOver={(e) => e.target.style.background = "#f0f0f0"}
                                    onMouseOut={(e) => e.target.style.background = "transparent"}
                                >
                                    Logout
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}