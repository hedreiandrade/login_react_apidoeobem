import React, { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { apiFeed } from "../services/api";
import { useExpireToken } from "../hooks/expireToken";
import { getVerifyToken } from "../ultils/verifyToken";
import { FaHeading } from "react-icons/fa6";
import '../styles/SocialHeader.css';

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
                        {loading ? "Loading..." : `${followersCount} Followers`}
                    </h5>
                </Link>

                <Link to="/following" className="btn btn-outline-primary social-header__count-link">
                    <h5 className="social-header__count-text">
                        {loading ? "Loading..." : `${followingCount} Following`}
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