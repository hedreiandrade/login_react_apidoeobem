import React, { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { apiFeed } from "../services/api";
import { useExpireToken } from "../hooks/expireToken";
import { getVerifyToken } from "../ultils/verifyToken";
import { FaHeading } from "react-icons/fa6";
import '../styles/SocialHeader.css';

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

export default function SocialHeader({ user }) {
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
        <header className="social-header">
            <Link to="/feed" className="social-header__logo">
                <h4>
                    &nbsp;&nbsp;
                    <FaHeading className="social-header__logo-icon" /> Media
                </h4>
            </Link>

            <div className="social-header__right">
                {/* Contador de seguidores (visível) */}
                <Link to="/followers" className="btn btn-outline-primary social-header__count-link">
                    <h5 className="social-header__count-text">
                        {loading ? "Loading..." : `${formatViews(followersCount)} Followers`}
                    </h5>
                </Link>

                <Link to="/following" className="btn btn-outline-primary social-header__count-link">
                    <h5 className="social-header__count-text">
                        {loading ? "Loading..." : `${(followingCount)} Following`}
                    </h5>
                </Link>

                {/* Menu de três pontos */}
                <div className="social-header__menu" ref={menuRef}>
                    <button
                        onClick={() => setMenuOpen(!menuOpen)}
                        className="social-header__menu-button"
                    >
                        &#8942; {/* Unicode para três pontos */}
                    </button>

                    {/* Menu dropdown */}
                    {menuOpen && (
                        <div className="social-header__dropdown">
                            <div className="social-header__dropdown-user">
                                <img
                                    src={user.photo}
                                    alt="User"
                                    className="social-header__dropdown-avatar"
                                    onClick={() => {
                                        window.location.href = `/profile/${localStorage.getItem('user_id')}`;
                                    }}
                                />
                            </div>
                            <div className="social-header__dropdown-links">
                                <Link to="/search" className="social-header__dropdown-link">
                                    Search
                                </Link>
                                <Link to="/edit-profile" className="social-header__dropdown-link">
                                    Edit
                                </Link>
                                <Link to="/verified" className="social-header__dropdown-link">
                                    Verified
                                </Link>
                                <Link to="/blockedUsers" className="social-header__dropdown-link">
                                    Blocked users
                                </Link>
                                <Link to="/logout" className="social-header__dropdown-link">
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