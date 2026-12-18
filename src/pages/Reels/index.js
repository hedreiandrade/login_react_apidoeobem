import React, { useState, useEffect, useRef, useCallback } from 'react';
import Footer from '../../components/Footer';
import SocialHeaderReels from '../../components/SocialHeaderReels';
import { Alert, Button, Input } from 'reactstrap';
import { apiFeed } from '../../services/api';
import '../../styles/Reels.css';
import { useExpireToken } from "../../hooks/expireToken";
import { getInitialsImage } from "../../ultils/initialsImage";
import { getVerifyToken } from "../../ultils/verifyToken";
import { Link } from 'react-router-dom';
import { AiFillHeart } from "react-icons/ai";
import { FaCommentDots, FaTimes, FaPlay, FaImage } from "react-icons/fa";
import { BiRepost } from "react-icons/bi";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { SiSimpleanalytics } from "react-icons/si";
import { useCountViews } from "../../hooks/useCountViews";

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

export default function ReelsPage() {
    useExpireToken();

    // Reels state
    const [reelsPosts, setReelsPosts] = useState([]);
    const [reelsPage, setReelsPage] = useState(1);
    const [reelsHasMore, setReelsHasMore] = useState(true);
    const [reelsLoading, setReelsLoading] = useState(false);
    const [error, setError] = useState('');

    // Interaction states
    const [likingPosts, setLikingPosts] = useState({});
    const [commentingPosts, setCommentingPosts] = useState({});
    const [expandedComments, setExpandedComments] = useState({});
    const [commentsData, setCommentsData] = useState({});
    const [commentTexts, setCommentTexts] = useState({});
    const [commentsLoading, setCommentsLoading] = useState({});
    const [repostingPosts, setRepostingPosts] = useState({});

    // Mídia nos comentários (mesma lógica do Feed)
    const [commentMediaFiles, setCommentMediaFiles] = useState({});
    const [commentMediaPreviews, setCommentMediaPreviews] = useState({});
    const [modalImage, setModalImage] = useState(null);
    const commentFileInputRefs = useRef({});

    // Descrição "See more" (toggle)
    const [expandedDescriptions, setExpandedDescriptions] = useState({});
    const [truncatedDescriptions, setTruncatedDescriptions] = useState({});

    // proporção real de cada vídeo { post_id: largura/altura } e tamanho da janela
    const [videoRatios, setVideoRatios] = useState({});
    const [winSize, setWinSize] = useState({ w: window.innerWidth, h: window.innerHeight });

    useEffect(() => {
        const onResize = () => setWinSize({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    const getSideSpace = (postId) => {
        const ratio = videoRatios[postId];
        if (!ratio || winSize.w <= 768) return null;

        const renderedVideoWidth = Math.min(winSize.w, winSize.h * ratio);
        const sideSpace = (winSize.w - renderedVideoWidth) / 2;
        return sideSpace < 200 ? null : sideSpace;
    };

    const getInfoStyle = (postId) => {
        const sideSpace = getSideSpace(postId);
        if (sideSpace === null) return undefined;
        return { right: 'auto', width: Math.floor(sideSpace - 16 - 12) };
    };

    const [descBottom, setDescBottom] = useState(null);

    useEffect(() => {
        const openId = Object.keys(expandedDescriptions).find(id => expandedDescriptions[id]);
        if (!openId) return;

        const raf = requestAnimationFrame(() => {
            const item = reelItemRefs.current[openId];
            if (!item) return;

            const probe = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 2);
            if (!probe || probe.closest('.reel-item') || probe.closest('.reel-description-overlay')) {
                setDescBottom(null);
                return;
            }

            let footerTop = null;
            let node = probe;
            while (node && node !== document.body) {
                const r = node.getBoundingClientRect();
                if (r.width >= window.innerWidth * 0.95 && r.height <= 160 && r.bottom >= window.innerHeight - 4) {
                    footerTop = r.top;
                }
                node = node.parentElement;
            }

            if (footerTop === null) {
                setDescBottom(null);
                return;
            }

            const itemBottom = item.getBoundingClientRect().bottom;
            setDescBottom(Math.max(0, Math.round(itemBottom - footerTop)));
        });

        return () => cancelAnimationFrame(raf);
    }, [expandedDescriptions, winSize]);

    const getDescriptionOverlayStyle = (postId) => {
        const style = {};
        const sideSpace = getSideSpace(postId);
        if (sideSpace !== null) style.width = Math.floor(sideSpace - 12);
        if (descBottom !== null) style.bottom = Math.max(0, descBottom - 1);
        return Object.keys(style).length ? style : undefined;
    };

    // Follow states (por user_id)
    const [followStatuses, setFollowStatuses] = useState({});
    const [checkingFollowStatuses, setCheckingFollowStatuses] = useState({});
    const [followLoadingStates, setFollowLoadingStates] = useState({});

    // Video states
    const [pausedStates, setPausedStates] = useState({});
    const [mutedStates, setMutedStates] = useState({});

    const reelsObserver = useRef();
    const videoRefs = useRef({});
    const reelItemRefs = useRef({});
    const isMountedRef = useRef(true);

    const descriptionRefs = useRef({});

    const commentsLoadingRef = useRef({});
    const commentsDataRef = useRef({});
    const commentSentinelRefs = useRef({});

    // cache persistente { user_id: isVerified }
    const verifiedUsersCacheRef = useRef(null);
    if (verifiedUsersCacheRef.current === null) {
        try {
            verifiedUsersCacheRef.current = JSON.parse(localStorage.getItem('users_verified_cache') || '{}');
        } catch {
            verifiedUsersCacheRef.current = {};
        }
    }

    const userId = parseInt(localStorage.getItem('user_id'));
    const name = localStorage.getItem('name') || 'User';
    const rawPhoto = localStorage.getItem('photo');
    const token = localStorage.getItem('login_token');

    const isValidPhoto = useCallback((photo) => {
        return photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';
    }, []);

    const user = {
        photo: isValidPhoto(rawPhoto) ? rawPhoto : getInitialsImage(name)
    };

    // ============================================================
    // NOVO: Incrementa count_views localmente (otimista) quando uma view é enfileirada
    // ============================================================
    const handleViewCounted = useCallback((postId) => {
        setReelsPosts(prev =>
            prev.map(post =>
                String(post.post_id) === String(postId)
                    ? { ...post, count_views: (post.count_views || 0) + 1 }
                    : post
            )
        );
    }, []);

    const { observePost } = useCountViews({
        userId,
        token,
        onViewCounted: handleViewCounted
    });

    // Mantém commentsDataRef sincronizado
    useEffect(() => {
        commentsDataRef.current = commentsData;
    }, [commentsData]);

    const getOriginalVerified = useCallback((post, ...allArrays) => {
        if (!post) return false;
        if (!post.is_repost) return post.verified_profile === true;

        if (post.original_post_id != null) {
            for (const arr of allArrays) {
                if (!arr) continue;
                const original = arr.find(
                    p => p && p.post_id != null && String(p.post_id) === String(post.original_post_id)
                );
                if (original) return original.verified_profile === true;
            }
        }

        if (post.original_verified_profile !== undefined && post.original_verified_profile !== null) {
            return post.original_verified_profile === true;
        }

        if (post.original_user_id != null && verifiedUsersCacheRef.current[post.original_user_id] !== undefined) {
            return verifiedUsersCacheRef.current[post.original_user_id] === true;
        }

        if (post.user_id != null && String(post.user_id) === String(post.original_user_id)) {
            return post.verified_profile === true;
        }

        return false;
    }, []);

    useEffect(() => {
        let changed = false;
        const cache = verifiedUsersCacheRef.current;
        const allPosts = reelsPosts;

        allPosts.forEach(p => {
            if (!p) return;
            const authorId = !p.is_repost
                ? p.user_id
                : (p.user_id != null && String(p.user_id) === String(p.original_user_id) ? p.original_user_id : null);
            if (authorId != null) {
                const isVerified = p.verified_profile === true;
                if (cache[authorId] !== isVerified) {
                    cache[authorId] = isVerified;
                    changed = true;
                }
            }
        });

        if (changed) {
            try {
                localStorage.setItem('users_verified_cache', JSON.stringify(cache));
            } catch { /* ignore quota errors */ }
        }
    }, [reelsPosts]);

    // ---------- Text with clickable links ----------
    const formatTextWithLinks = useCallback((text) => {
        if (!text || typeof text !== 'string') return text;

        const urlRegex = /(\b(https?:\/\/|www\.)[^\s]+|\b[\w.-]+\.(com|org|net|br|io|co|in|info|edu|gov|me|dev|app)[^\s]*)/gi;

        const parts = [];
        let lastIndex = 0;
        let match;

        const regex = new RegExp(urlRegex.source, urlRegex.flags);
        while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parts.push(text.substring(lastIndex, match.index));
            }

            const url = match[0];
            let displayUrl = url;
            let href = url;

            if (url.startsWith('www.')) {
                href = `https://${url}`;
            } else if (!url.startsWith('http://') && !url.startsWith('https://')) {
                href = `https://${url}`;
            }

            const punctuationRegex = /[.,;!?]+$/;
            const punctuationMatch = punctuationRegex.exec(url);

            if (punctuationMatch) {
                const cleanUrl = url.substring(0, punctuationMatch.index);
                const punctuation = punctuationMatch[0];

                if (cleanUrl.startsWith('www.')) {
                    href = `https://${cleanUrl}`;
                } else if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
                    href = `https://${cleanUrl}`;
                }

                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="reel-text-link"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {cleanUrl}
                    </a>
                );
                parts.push(punctuation);
            } else {
                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="reel-text-link"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {displayUrl}
                    </a>
                );
            }

            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < text.length) {
            parts.push(text.substring(lastIndex));
        }

        return parts.length === 0 ? text : parts;
    }, []);

    // ---------- Fetch Reels ----------
    const fetchReels = useCallback(async (pageNum = reelsPage) => {
        if (isMountedRef.current) setReelsLoading(true);
        if (isMountedRef.current) setError('');

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/verticalReels/${userId}/${pageNum}/5`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current && response.data.data.length > 0) {
                setReelsPosts(prev => {
                    const existingIds = new Set(prev.map(post => post.post_id));
                    const newPosts = response.data.data.filter(post => !existingIds.has(post.post_id));
                    return [...prev, ...newPosts];
                });
            }

            if (isMountedRef.current && pageNum >= response.data.last_page) {
                setReelsHasMore(false);
            }
        } catch (err) {
            if (isMountedRef.current) {
                if (err.response?.status === 401) {
                    window.location.href = "/";
                    return;
                }
                setError('Failed to load reels');
            }
        } finally {
            if (isMountedRef.current) setReelsLoading(false);
        }
    }, [token, reelsPage, userId]);

    // ---------- Lifecycle ----------
    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    useEffect(() => {
        if (reelsHasMore) {
            fetchReels(reelsPage);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reelsPage, reelsHasMore]);

    // ---------- Infinite scroll ----------
    const lastReelsPostRef = useCallback(node => {
        if (reelsLoading) return;
        if (reelsObserver.current) reelsObserver.current.disconnect();

        requestAnimationFrame(() => {
            reelsObserver.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && reelsHasMore && isMountedRef.current) {
                    setReelsPage(prevPage => prevPage + 1);
                }
            }, { rootMargin: '300px', threshold: 0.1 });

            if (node) reelsObserver.current.observe(node);
        });
    }, [reelsLoading, reelsHasMore]);

    // ---------- Autoplay on visible ----------
    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const postId = entry.target.dataset.postId;
                const video = videoRefs.current[postId];
                if (!video) return;

                if (entry.isIntersecting) {
                    video.play().catch(() => {});
                    setPausedStates(prev => ({ ...prev, [postId]: false }));
                } else {
                    try { video.pause(); } catch (e) {}
                    video.currentTime = 0;
                }
            });
        }, { threshold: 0.6 });

        Object.values(reelItemRefs.current).forEach(el => {
            if (el) observer.observe(el);
        });

        return () => observer.disconnect();
    }, [reelsPosts]);

    // ---------- Video controls ----------
    const togglePlay = useCallback((postId) => {
        const video = videoRefs.current[postId];
        if (!video) return;

        if (video.paused) {
            video.play().catch(() => {});
            setPausedStates(prev => ({ ...prev, [postId]: false }));
        } else {
            video.pause();
            setPausedStates(prev => ({ ...prev, [postId]: true }));
        }
    }, []);

    const toggleMute = useCallback((postId) => {
        const video = videoRefs.current[postId];
        if (!video) return;

        video.muted = !video.muted;
        setMutedStates(prev => ({ ...prev, [postId]: video.muted }));
    }, []);

    // ======================== FOLLOW ========================
    const checkIsFollowed = useCallback(async (targetUserId) => {
        if (parseInt(targetUserId) === userId) return;
        if (checkingFollowStatuses[targetUserId]) return;
        if (followStatuses[targetUserId] !== undefined) return;

        setCheckingFollowStatuses(prev => ({ ...prev, [targetUserId]: true }));

        try {
            const response = await apiFeed.post('/isFollowed', {
                user_id: parseInt(targetUserId),
                follower_id: userId
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current) {
                setFollowStatuses(prev => ({
                    ...prev,
                    [targetUserId]: !!response.data.is_followed
                }));
            }
        } catch (err) {
            console.error('Error checking follow status:', err);
            if (isMountedRef.current) {
                setFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
            }
        } finally {
            if (isMountedRef.current) {
                setCheckingFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
            }
        }
    }, [userId, token, checkingFollowStatuses, followStatuses]);

    const followUser = useCallback(async (targetUserId) => {
        setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: true }));
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.post('/follow', {
                user_id: parseInt(targetUserId),
                follower_id: userId
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(response.data.response || 'Failed to follow user');
                } else {
                    setFollowStatuses(prev => ({ ...prev, [targetUserId]: true }));
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to follow user');
        } finally {
            if (isMountedRef.current) {
                setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: false }));
            }
        }
    }, [token, userId]);

    const unfollowUser = useCallback(async (targetUserId) => {
        setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: true }));
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.post('/unFollow', {
                user_id: parseInt(targetUserId),
                follower_id: userId
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(response.data.response || 'Failed to unfollow user');
                } else {
                    setFollowStatuses(prev => ({ ...prev, [targetUserId]: false }));
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to unfollow user');
        } finally {
            if (isMountedRef.current) {
                setFollowLoadingStates(prev => ({ ...prev, [targetUserId]: false }));
            }
        }
    }, [token, userId]);

    useEffect(() => {
        if (!reelsPosts.length) return;

        const uniqueUserIds = [...new Set(
            reelsPosts.map(p => (p.is_repost ? p.original_user_id : p.user_id))
        )];

        uniqueUserIds.forEach(uid => {
            if (
                parseInt(uid) !== userId &&
                followStatuses[uid] === undefined &&
                !checkingFollowStatuses[uid]
            ) {
                checkIsFollowed(uid);
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reelsPosts, userId]);

    // ---------- Handlers ----------
    const handleLike = useCallback(async (postId, currentLikes, isCurrentlyLiked) => {
        if (likingPosts[postId]) return;
        setLikingPosts(prev => ({ ...prev, [postId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const endpoint = isCurrentlyLiked ? '/unLike' : '/like';
            const data = { post_id: postId, user_id: userId };

            const response = await apiFeed.post(endpoint, data, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(`Failed to ${isCurrentlyLiked ? 'unlike' : 'like'} reel`);
                } else {
                    setReelsPosts(prev =>
                        prev.map(post =>
                            post.post_id === postId
                                ? {
                                    ...post,
                                    number_likes: isCurrentlyLiked ? currentLikes - 1 : currentLikes + 1,
                                    user_has_liked: !isCurrentlyLiked
                                }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError(`Failed to ${isCurrentlyLiked ? 'unlike' : 'like'} reel`);
            }
        } finally {
            if (isMountedRef.current) {
                setLikingPosts(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, likingPosts, userId]);

    const handleRepost = useCallback(async (originalPostId, originalUserId, originalDescription, originalMediaLink) => {
        if (repostingPosts[originalPostId]) return;
        setRepostingPosts(prev => ({ ...prev, [originalPostId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const repostData = {
                user_id: userId,
                description: originalDescription,
                media_link: originalMediaLink,
                is_repost: true,
                original_user_id: originalUserId,
                original_post_id: originalPostId,
            };

            const response = await apiFeed.post('/rePosts', repostData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(response.data.error);
                } else {
                    setReelsPosts(prev =>
                        prev.map(post =>
                            post.post_id === originalPostId
                                ? { ...post, number_reposts: (post.number_reposts || 0) + 1 }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to repost');
        } finally {
            if (isMountedRef.current) {
                setRepostingPosts(prev => ({ ...prev, [originalPostId]: false }));
            }
        }
    }, [token, repostingPosts, userId]);

    const handleDeletePost = useCallback(async (postId) => {
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const response = await apiFeed.delete(`/posts/${postId}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError('Failed to delete reel');
                } else {
                    setReelsPosts(prev => prev.filter(post => post.post_id !== postId));
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to delete reel');
        }
    }, [token]);

    // ---------- Comments ----------
    const fetchComments = useCallback(async (postId, pageNum = 1) => {
        if (commentsLoadingRef.current[postId]) return;
        commentsLoadingRef.current[postId] = true;
        setCommentsLoading(prev => ({ ...prev, [postId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/comments/${userId}/${postId}/${pageNum}/5`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (isMountedRef.current) {
                setCommentsData(prev => ({
                    ...prev,
                    [postId]: {
                        data: pageNum === 1
                            ? response.data.data || []
                            : [...(prev[postId]?.data || []), ...(response.data.data || [])],
                        currentPage: pageNum,
                        lastPage: response.data.last_page,
                        hasMore: pageNum < response.data.last_page
                    }
                }));
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to load comments');
        } finally {
            commentsLoadingRef.current[postId] = false;
            if (isMountedRef.current) {
                setCommentsLoading(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, userId]);

    const toggleComments = useCallback(async (postId) => {
        if (expandedComments[postId]) {
            setExpandedComments(prev => ({ ...prev, [postId]: false }));
        } else {
            setExpandedComments(prev => ({ ...prev, [postId]: true }));
            await fetchComments(postId, 1);
        }
    }, [expandedComments, fetchComments]);

    // ---------- Mídia nos comentários ----------
    const handleCommentMediaChange = useCallback((postId, e) => {
        const file = e.target.files[0];
        if (file) {
            setCommentMediaFiles(prev => ({ ...prev, [postId]: file }));

            const reader = new FileReader();
            reader.onloadend = () => {
                setCommentMediaPreviews(prev => ({
                    ...prev,
                    [postId]: { url: reader.result, type: file.type }
                }));
            };
            reader.readAsDataURL(file);
        }
        e.target.value = '';
    }, []);

    const removeCommentMedia = useCallback((postId) => {
        setCommentMediaFiles(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
        setCommentMediaPreviews(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
    }, []);

    const renderCommentMedia = useCallback((url) => {
        if (!url || typeof url !== 'string') return null;

        const isVideo = url.toLowerCase().match(/\.(mp4|webm|ogg)$/);
        const isImage = url.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp)$/);

        if (isVideo) {
            return (
                <div className="reel-comment-media-container">
                    <video src={url} controls className="reel-comment-media" />
                </div>
            );
        } else if (isImage) {
            return (
                <div
                    className="reel-comment-media-container"
                    onClick={() => setModalImage(url)}
                    style={{ cursor: 'pointer' }}
                >
                    <img src={url} alt="Comment media" className="reel-comment-media" />
                </div>
            );
        }
        return null;
    }, []);

    const handleAddComment = useCallback(async (postId) => {
        const commentText = commentTexts[postId] || '';
        const mediaFile = commentMediaFiles[postId];

        if (!commentText.trim() && !mediaFile) return;
        setCommentingPosts(prev => ({ ...prev, [postId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const data = new FormData();
            data.append('post_id', postId);
            data.append('user_id', userId);
            data.append('comment', commentText);
            if (mediaFile) {
                data.append('media_link', mediaFile);
            }

            const response = await apiFeed.post('/comments', data, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError('Failed to comment on reel');
                } else {
                    await fetchComments(postId, 1);
                    setCommentTexts(prev => ({ ...prev, [postId]: '' }));
                    removeCommentMedia(postId);
                    setReelsPosts(prev =>
                        prev.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: (post.number_comments || 0) + 1 }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to comment on reel');
        } finally {
            if (isMountedRef.current) {
                setCommentingPosts(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, commentTexts, commentMediaFiles, fetchComments, userId, removeCommentMedia]);

    const handleDeleteComment = useCallback(async (postId, commentId) => {
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const response = await apiFeed.delete(`/comments/${commentId}`, {
                data: { user_id: userId },
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError('Failed to delete comment');
                } else {
                    setCommentsData(prev => ({
                        ...prev,
                        [postId]: {
                            ...prev[postId],
                            data: prev[postId]?.data?.filter(c => c.id !== commentId) || []
                        }
                    }));
                    setReelsPosts(prev =>
                        prev.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: Math.max(0, (post.number_comments || 1) - 1) }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) setError('Failed to delete comment');
        }
    }, [token, userId]);

    const handleCommentTextChange = useCallback((postId, text) => {
        setCommentTexts(prev => ({ ...prev, [postId]: text }));
    }, []);

    // ---------- Auto-load próxima página de comentários ----------
    useEffect(() => {
        if (Object.keys(commentsData).length === 0) return;

        const checkSentinels = () => {
            Object.entries(commentSentinelRefs.current).forEach(([postIdStr, node]) => {
                if (!node) return;
                const postId = parseInt(postIdStr, 10);
                const meta = commentsDataRef.current[postId];
                if (!meta?.hasMore) return;
                if (commentsLoadingRef.current[postId]) return;

                const rect = node.getBoundingClientRect();
                const isVisible =
                    rect.top < window.innerHeight + 200 && rect.bottom > -200;
                if (isVisible) {
                    fetchComments(postId, (meta.currentPage || 1) + 1);
                }
            });
        };

        const t = setTimeout(checkSentinels, 100);

        document.addEventListener('scroll', checkSentinels, true);
        window.addEventListener('resize', checkSentinels);
        return () => {
            clearTimeout(t);
            document.removeEventListener('scroll', checkSentinels, true);
            window.removeEventListener('resize', checkSentinels);
        };
    }, [commentsData, fetchComments]);

    // ---------- Follow Button Renderer ----------
    const renderFollowButton = useCallback((targetUserId) => {
        if (parseInt(targetUserId) === userId) return null;

        const isChecking = checkingFollowStatuses[targetUserId];
        const isLoading = followLoadingStates[targetUserId];
        const isFollowed = followStatuses[targetUserId];

        if (isChecking) {
            return <button className="reel-follow-btn" disabled>Loading...</button>;
        }

        if (isLoading) {
            return (
                <button className="reel-follow-btn" disabled>
                    {isFollowed ? 'Unfollowing...' : 'Following...'}
                </button>
            );
        }

        if (isFollowed) {
            return (
                <button
                    className="reel-follow-btn reel-following-btn"
                    onClick={() => unfollowUser(targetUserId)}
                >
                    Following
                </button>
            );
        }

        return (
            <button
                className="reel-follow-btn reel-follow-primary-btn"
                onClick={() => followUser(targetUserId)}
            >
                Follow
            </button>
        );
    }, [userId, checkingFollowStatuses, followLoadingStates, followStatuses, followUser, unfollowUser]);

    // ---------- Description "See more" helpers ----------
    const measureDescriptions = useCallback(() => {
        setTruncatedDescriptions(prev => {
            let changed = false;
            const next = { ...prev };

            Object.entries(descriptionRefs.current).forEach(([postId, el]) => {
                if (!el) return;
                const isTruncated = el.scrollHeight > el.clientHeight + 1;
                if (next[postId] !== isTruncated) {
                    next[postId] = isTruncated;
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, []);

    useEffect(() => {
        const raf = requestAnimationFrame(measureDescriptions);
        window.addEventListener('resize', measureDescriptions);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', measureDescriptions);
        };
    }, [reelsPosts, measureDescriptions, videoRatios, winSize]);

    const toggleDescription = useCallback((postId) => {
        setExpandedDescriptions(prev => ({ ...prev, [postId]: !prev[postId] }));
    }, []);

    // ---------- Modal de imagem (comentários) ----------
    const renderImageModal = () => {
        if (!modalImage) return null;
        return (
            <div
                className="reel-image-modal"
                onClick={() => setModalImage(null)}
            >
                <img
                    src={modalImage}
                    alt="Enlarged preview"
                    className="reel-image-modal-img"
                />
                <button
                    type="button"
                    className="reel-image-modal-close"
                    onClick={() => setModalImage(null)}
                >
                    <FaTimes />
                </button>
            </div>
        );
    };

    // ---------- Render ----------
    return (
        <div className="reels-page">
            <SocialHeaderReels user={user} />

            <div className="reels-container">
                {error && (
                    <Alert color="danger" fade={false} className="reels-alert">
                        {error}
                    </Alert>
                )}

                {reelsPosts.map((post, index) => {
                    const isLast = index === reelsPosts.length - 1;

                    const isRepost = post.is_repost === true || post.is_repost === 1;
                    const displayUserId = isRepost ? post.original_user_id : post.user_id;
                    const displayName = isRepost ? post.original_user_name : post.name;
                    const displayPhoto = isRepost ? post.original_user_photo : post.photo;

                    const photo = isValidPhoto(displayPhoto)
                        ? displayPhoto
                        : getInitialsImage(displayName);

                    const hasLiked = post.user_has_liked === 1 || post.user_has_liked === true;
                    const isLiking = likingPosts[post.post_id] || false;
                    const isCommenting = commentingPosts[post.post_id] || false;
                    const isCommentsExpanded = expandedComments[post.post_id] || false;
                    const postComments = commentsData[post.post_id]?.data || [];
                    const currentCommentText = commentTexts[post.post_id] || '';
                    const isCommentsLoading = commentsLoading[post.post_id] || false;
                    const isReposting = repostingPosts[post.post_id] || false;
                    const isPaused = pausedStates[post.post_id] || false;
                    const isMuted = mutedStates[post.post_id] !== false;
                    const isPostOwner = parseInt(post.user_id) === userId;

                    const commentsHasMore = commentsData[post.post_id]?.hasMore || false;
                    const commentMediaPreview = commentMediaPreviews[post.post_id];

                    const isDescriptionExpanded = expandedDescriptions[post.post_id] || false;
                    const showSeeMore = truncatedDescriptions[post.post_id] === true;

                    const isVerifiedAuthor = getOriginalVerified(post, reelsPosts);

                    return (
                        <div
                            key={post.post_id}
                            ref={el => {
                                reelItemRefs.current[post.post_id] = el;
                                observePost(post.post_id, el);
                                if (isLast && lastReelsPostRef) lastReelsPostRef(el);
                            }}
                            className="reel-item"
                            data-post-id={post.post_id}
                            data-index={index}
                        >
                            {/* Vídeo */}
                            <video
                                ref={el => { videoRefs.current[post.post_id] = el; }}
                                src={post.media_link}
                                className="reel-video"
                                loop
                                playsInline
                                muted
                                autoPlay
                                preload="metadata"
                                onLoadedMetadata={(e) => {
                                    const { videoWidth, videoHeight } = e.target;
                                    if (videoWidth && videoHeight) {
                                        setVideoRatios(prev => (
                                            prev[post.post_id] === videoWidth / videoHeight
                                                ? prev
                                                : { ...prev, [post.post_id]: videoWidth / videoHeight }
                                        ));
                                    }
                                }}
                                onClick={() => togglePlay(post.post_id)}
                            />

                            {isPaused && (
                                <div className="reel-play-overlay" onClick={() => togglePlay(post.post_id)}>
                                    <FaPlay size={70} color="rgba(255,255,255,0.85)" />
                                </div>
                            )}

                            <button
                                className="reel-mute-btn"
                                onClick={() => toggleMute(post.post_id)}
                                title={isMuted ? 'Unmute' : 'Mute'}
                            >
                                {isMuted ? '🔇' : '🔊'}
                            </button>

                            {isPostOwner && (
                                <button
                                    className="reel-owner-delete"
                                    onClick={() => handleDeletePost(post.post_id)}
                                    title={isRepost ? 'Delete repost' : 'Delete reel'}
                                >
                                    ×
                                </button>
                            )}

                            <div className="reel-actions">
                                <button
                                    className="reel-action-btn"
                                    onClick={() => handleLike(post.post_id, post.number_likes, hasLiked)}
                                    disabled={isLiking}
                                >
                                    <AiFillHeart size={32} color={hasLiked ? '#ed4956' : '#ffffff'} />
                                    <span className="reel-action-count">{formatViews(post.number_likes) || 0}</span>
                                </button>

                                <button
                                    className="reel-action-btn"
                                    onClick={() => toggleComments(post.post_id)}
                                >
                                    <FaCommentDots size={30} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.number_comments) || 0}</span>
                                </button>

                                <button
                                    className="reel-action-btn"
                                    onClick={() => handleRepost(
                                        post.post_id,
                                        post.original_user_id || post.user_id,
                                        post.description,
                                        post.media_link
                                    )}
                                    disabled={isReposting}
                                >
                                    <BiRepost size={34} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.number_reposts) || 0}</span>
                                </button>

                                {/* NOVO: Botão de visualizações (não clicável) */}
                                <button
                                    className="reel-action-btn"
                                    title="Visualizações"
                                    style={{ pointerEvents: 'none', cursor: 'default' }}
                                >
                                    <SiSimpleanalytics size={30} color="#ffffff" />
                                    <span className="reel-action-count">{formatViews(post.count_views) || 0}</span>
                                </button>
                            </div>

                            <div className="reel-info" style={getInfoStyle(post.post_id)}>
                                {isRepost && (
                                    <div className="reel-repost-indicator">
                                        <BiRepost size={14} style={{ marginRight: '5px' }} />
                                        <small>
                                            <strong>{post.name}</strong>
                                            {post.verified_profile === true && (
                                                <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                            )}
                                            {' '}reposted
                                        </small>
                                    </div>
                                )}

                                <div className="reel-user-row">
                                    <Link to={`/profile/${displayUserId}`}>
                                        <img
                                            src={photo}
                                            alt={displayName}
                                            className="reel-user-photo"
                                            onError={(e) => {
                                                e.target.src = getInitialsImage(displayName);
                                            }}
                                        />
                                    </Link>

                                    <strong className="reel-username">
                                        <span className="reel-username-text">{displayName}</span>
                                        {isVerifiedAuthor && (
                                            <RiVerifiedBadgeFill
                                                className="verified-badge reel-verified-badge"
                                                title="Verified"
                                                size={14}
                                            />
                                        )}
                                    </strong>

                                    {renderFollowButton(displayUserId)}
                                </div>

                                {post.description && (
                                    <>
                                        <p
                                            className="reel-description"
                                            ref={el => { descriptionRefs.current[post.post_id] = el; }}
                                        >
                                            {formatTextWithLinks(post.description)}
                                        </p>
                                        {showSeeMore && (
                                            <button
                                                type="button"
                                                className="reel-see-more-btn"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleDescription(post.post_id);
                                                }}
                                            >
                                                See more
                                            </button>
                                        )}
                                    </>
                                )}
                            </div>

                            {/* Overlay de descrição completa (toggle) */}
                            {isDescriptionExpanded && post.description && (
                                <div
                                    className="reel-description-overlay"
                                    style={getDescriptionOverlayStyle(post.post_id)}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="reel-description-header">
                                        <span>Description</span>
                                        <button
                                            className="reel-description-close"
                                            onClick={() => toggleDescription(post.post_id)}
                                        >
                                            <FaTimes />
                                        </button>
                                    </div>

                                    <div className="reel-description-body">
                                        {formatTextWithLinks(post.description)}
                                    </div>
                                </div>
                            )}

                            {isCommentsExpanded && (
                                <div className="reel-comments-overlay" onClick={(e) => e.stopPropagation()}>
                                    <div className="reel-comments-header">
                                        <span>Comments</span>
                                        <button
                                            className="reel-comments-close"
                                            onClick={() => toggleComments(post.post_id)}
                                        >
                                            <FaTimes />
                                        </button>
                                    </div>

                                    <div className="reel-comments-list">
                                        {isCommentsLoading && postComments.length === 0 ? (
                                            <p className="reel-comments-empty">Loading...</p>
                                        ) : postComments.length > 0 ? (
                                            <>
                                                {postComments.map((comment) => {
                                                    const commentUserPhoto = isValidPhoto(comment.photo)
                                                        ? comment.photo
                                                        : getInitialsImage(comment.name);

                                                    return (
                                                        <div key={comment.id} className="reel-comment-item">
                                                            <Link to={`/profile/${comment.user_id}`}>
                                                                <img
                                                                    src={commentUserPhoto}
                                                                    alt={comment.name}
                                                                    className="reel-comment-photo"
                                                                    onError={(e) => {
                                                                        e.target.src = getInitialsImage(comment.name);
                                                                    }}
                                                                />
                                                            </Link>
                                                            <div className="reel-comment-content">
                                                                <strong className="reel-comment-name">
                                                                    {comment.name}
                                                                    {comment.verified_profile === true && (
                                                                        <RiVerifiedBadgeFill
                                                                            className="verified-badge reel-verified-badge"
                                                                            size={12}
                                                                        />
                                                                    )}
                                                                </strong>
                                                                <p className="reel-comment-text">
                                                                    {formatTextWithLinks(comment.comment)}
                                                                </p>
                                                                {comment.media_link_comment && renderCommentMedia(comment.media_link_comment)}
                                                                <small className="reel-comment-date">
                                                                    {new Date(comment.created_at).toLocaleString()}
                                                                </small>
                                                            </div>
                                                            {(parseInt(comment.user_id) === userId || parseInt(post.user_id) === userId) && (
                                                                <button
                                                                    className="reel-comment-delete"
                                                                    onClick={() => handleDeleteComment(post.post_id, comment.id)}
                                                                    title="Delete comment"
                                                                >
                                                                    ×
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}

                                                {commentsHasMore && (
                                                    <div
                                                        ref={el => { commentSentinelRefs.current[post.post_id] = el; }}
                                                        className="reel-comments-sentinel"
                                                        style={{ height: 20, width: '100%' }}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </>
                                        ) : (
                                            <p className="reel-comments-empty">No comments yet</p>
                                        )}
                                    </div>

                                    {commentMediaPreview && (
                                        <div className="reel-comment-media-preview-wrap">
                                            <div className="reel-comment-media-preview">
                                                {commentMediaPreview.type.startsWith('video') ? (
                                                    <video
                                                        src={commentMediaPreview.url}
                                                        className="reel-comment-media-preview-item"
                                                        controls
                                                    />
                                                ) : (
                                                    <img
                                                        src={commentMediaPreview.url}
                                                        alt="Preview"
                                                        className="reel-comment-media-preview-item"
                                                    />
                                                )}
                                                <button
                                                    type="button"
                                                    className="reel-comment-media-remove-btn"
                                                    onClick={() => removeCommentMedia(post.post_id)}
                                                    title="Remove media"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="reel-comment-form">
                                        <Input
                                            type="textarea"
                                            value={currentCommentText}
                                            onChange={e => handleCommentTextChange(post.post_id, e.target.value)}
                                            placeholder="Add a comment..."
                                            rows="1"
                                            className="reel-comment-input"
                                        />
                                        <input
                                            type="file"
                                            ref={el => { commentFileInputRefs.current[post.post_id] = el; }}
                                            onChange={(e) => handleCommentMediaChange(post.post_id, e)}
                                            accept="image/*,video/*"
                                            style={{ display: 'none' }}
                                        />
                                        <button
                                            type="button"
                                            className="reel-comment-media-btn"
                                            onClick={() => commentFileInputRefs.current[post.post_id]?.click()}
                                            title="Attach image or video"
                                        >
                                            <FaImage size={16} />
                                        </button>
                                        <Button
                                            color="primary"
                                            size="sm"
                                            onClick={() => handleAddComment(post.post_id)}
                                            disabled={(!currentCommentText.trim() && !commentMediaFiles[post.post_id]) || isCommenting}
                                            className="reel-comment-submit"
                                        >
                                            {isCommenting ? '...' : 'Post'}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}

                {reelsLoading && <div className="reels-loading">Loading...</div>}

                {!reelsHasMore && reelsPosts.length > 0 && (
                    <div className="reels-end">No more reels</div>
                )}
            </div>

            {renderImageModal()}

            <Footer showOnScroll={true} />
        </div>
    );
}