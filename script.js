// Language System
const translations = {
    en: {
        nav: {
            home: 'Home',
            projects: 'Projects',
            contact: 'Contact'
        },
        hero: {
            greeting: "Hello, I'm",
            description: "Mobile application developer and Flutter specialist. I develop modern and high-performance mobile applications with a focus on user experience.",
            projects: "My Projects",
            contact: "Contact"
        },
        typing: [
            'Mobile Application Developer',
            'Flutter & iOS Specialist',
            'UI/UX Enthusiast',
            'Problem Solver'
        ],
        projects: {
            title: "My Projects",
            subtitle: "Published mobile applications on the App Store",
            viewAppStore: "View on App Store →",
            ants: {
                description: "A fun casual game where you smash bugs to protect your cake. Built with Flutter Flame Game Engine."
            },
            followscope: {
                description: "Analyze your Instagram account in depth. Access detailed information such as follower statistics, engagement data, and content performance."
            },
            blockpuzzle: {
                description: "Classic block puzzle experience redesigned with modern visuals and fluid animations."
            },
            election: {
                description: "Interactive simulation app where users experience election dynamics."
            },
            applepie: {
                description: "A relaxing casual game about timing, baking, and fun animation effects."
            }
        },
        contact: {
            title: "Contact",
            subtitle: "Get in touch with me for your projects"
        },
        footer: {
            rights: "All rights reserved"
        }
    },
    tr: {
        nav: {
            home: 'Ana Sayfa',
            projects: 'Projeler',
            contact: 'İletişim'
        },
        hero: {
            greeting: "Merhaba, Ben",
            description: "Mobil uygulama geliştirici ve Flutter uzmanı. Kullanıcı deneyimini ön planda tutan, modern ve performanslı mobil uygulamalar geliştiriyorum.",
            projects: "Projelerim",
            contact: "İletişim"
        },
        typing: [
            'Mobil Uygulama Geliştirici',
            'Flutter & iOS Uzmanı',
            'UI/UX Meraklısı',
            'Problem Çözücü'
        ],
        projects: {
            title: "Projelerim",
            subtitle: "App Store'da yayınlanmış mobil uygulamalarım",
            viewAppStore: "App Store'da Görüntüle →",
            ants: {
                description: "Kekinizi korumak için böcekleri ezen eğlenceli bir casual oyun. Flutter Flame Game Engine ile geliştirildi."
            },
            followscope: {
                description: "Instagram hesabınızı derinlemesine analiz edin. Takipçi istatistikleri, etkileşim verileri ve içerik performansı gibi detaylı bilgilere erişin."
            },
            blockpuzzle: {
                description: "Modern görsel tasarım ve akıcı animasyonlarla yeniden tasarlanmış klasik blok bulmaca deneyimi."
            },
            election: {
                description: "Kullanıcıların seçim dinamiklerini deneyimlediği interaktif simülasyon uygulaması."
            },
            applepie: {
                description: "Zamanlama, pişirme ve eğlenceli animasyon efektleri içeren rahatlatıcı bir casual oyun."
            }
        },
        contact: {
            title: "İletişim",
            subtitle: "Projeleriniz için benimle iletişime geçin"
        },
        footer: {
            rights: "Tüm hakları saklıdır"
        }
    }
};

// Get saved language or default to English
let currentLang = localStorage.getItem('language') || 'en';

// Update HTML lang attribute
document.documentElement.lang = currentLang;

// Translation function
function translate(key) {
    const keys = key.split('.');
    let value = translations[currentLang];
    for (const k of keys) {
        value = value?.[k];
    }
    return value || key;
}

// Update all translatable elements
function updateLanguage() {
    document.documentElement.lang = currentLang;
    
    // Update all elements with data-i18n attribute
    document.querySelectorAll('[data-i18n]').forEach(element => {
        const key = element.getAttribute('data-i18n');
        const translation = translate(key);
        if (translation) {
            element.textContent = translation;
        }
    });
    
    // Update language buttons
    document.querySelectorAll('.lang-btn').forEach(btn => {
        if (btn.getAttribute('data-lang') === currentLang) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    // Update typing animation texts
    typingTexts = translations[currentLang].typing;
    currentTextIndex = 0;
    currentCharIndex = 0;
    isDeleting = false;
    if (typingElement) {
        typeText();
    }
    
    // Save language preference
    localStorage.setItem('language', currentLang);
}

// Language switcher event listeners
document.addEventListener('DOMContentLoaded', () => {
    typingElement = document.getElementById('typing-text');
    
    const langButtons = document.querySelectorAll('.lang-btn');
    langButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            currentLang = btn.getAttribute('data-lang');
            updateLanguage();
        });
    });
    
    // Initial language update
    updateLanguage();
});

// Typing Animation
let typingTexts = translations[currentLang].typing;

let currentTextIndex = 0;
let currentCharIndex = 0;
let isDeleting = false;
let typingElement = null;

function typeText() {
    const currentText = typingTexts[currentTextIndex];
    
    if (isDeleting) {
        typingElement.textContent = currentText.substring(0, currentCharIndex - 1);
        currentCharIndex--;
    } else {
        typingElement.textContent = currentText.substring(0, currentCharIndex + 1);
        currentCharIndex++;
    }

    if (!isDeleting && currentCharIndex === currentText.length) {
        isDeleting = true;
        setTimeout(typeText, 2000);
        return;
    }

    if (isDeleting && currentCharIndex === 0) {
        isDeleting = false;
        currentTextIndex = (currentTextIndex + 1) % typingTexts.length;
        setTimeout(typeText, 500);
        return;
    }

    const speed = isDeleting ? 50 : 100;
    setTimeout(typeText, speed);
}

// Start typing animation when page loads (will be restarted by updateLanguage)
window.addEventListener('load', () => {
    setTimeout(() => {
        if (typingElement) {
            typeText();
        }
    }, 1000);
});

// Navbar scroll effect
const navbar = document.getElementById('navbar');
let lastScroll = 0;

window.addEventListener('scroll', () => {
    const currentScroll = window.pageYOffset;
    
    if (currentScroll > 100) {
        navbar.classList.add('scrolled');
    } else {
        navbar.classList.remove('scrolled');
    }
    
    lastScroll = currentScroll;
});

// Mobile menu toggle
const hamburger = document.getElementById('hamburger');
const navMenu = document.getElementById('nav-menu');
const navLinks = document.querySelectorAll('.nav-link');

hamburger.addEventListener('click', () => {
    hamburger.classList.toggle('active');
    navMenu.classList.toggle('active');
});

navLinks.forEach(link => {
    link.addEventListener('click', () => {
        hamburger.classList.remove('active');
        navMenu.classList.remove('active');
    });
});

// Smooth scroll for navigation links
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            const offsetTop = target.offsetTop - 80;
            window.scrollTo({
                top: offsetTop,
                behavior: 'smooth'
            });
        }
    });
});

// Intersection Observer for animations
const observerOptions = {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('visible');
        }
    });
}, observerOptions);

// Observe elements for animation
document.addEventListener('DOMContentLoaded', () => {
    // Skill items
    const skillItems = document.querySelectorAll('.skill-item');
    skillItems.forEach(item => {
        observer.observe(item);
        
        item.addEventListener('animationend', () => {
            const skillLevel = item.getAttribute('data-skill');
            const progressBar = item.querySelector('.skill-progress');
            if (progressBar) {
                progressBar.style.setProperty('--skill-width', `${skillLevel}%`);
            }
        });
    });

    // Project cards
    const projectCards = document.querySelectorAll('.project-card');
    projectCards.forEach((card, index) => {
        observer.observe(card);
        card.style.animationDelay = `${index * 0.1}s`;
    });

    // Contact cards
    const contactCards = document.querySelectorAll('.contact-card');
    contactCards.forEach((card, index) => {
        observer.observe(card);
        card.style.animationDelay = `${index * 0.1}s`;
    });

    // Detail items
    const detailItems = document.querySelectorAll('.detail-item');
    detailItems.forEach((item, index) => {
        observer.observe(item);
        item.style.animationDelay = `${index * 0.2}s`;
    });
});

// Parallax effect for hero section
window.addEventListener('scroll', () => {
    const scrolled = window.pageYOffset;
    const hero = document.querySelector('.hero');
    if (hero && scrolled < window.innerHeight) {
        const orbs = document.querySelectorAll('.gradient-orb');
        orbs.forEach((orb, index) => {
            const speed = (index + 1) * 0.5;
            orb.style.transform = `translate(${scrolled * speed * 0.1}px, ${scrolled * speed * 0.1}px)`;
        });
    }
});

// Add active class to nav link based on scroll position
const sections = document.querySelectorAll('section[id]');

function activateNavLink() {
    const scrollY = window.pageYOffset;

    sections.forEach(section => {
        const sectionHeight = section.offsetHeight;
        const sectionTop = section.offsetTop - 100;
        const sectionId = section.getAttribute('id');
        const navLink = document.querySelector(`.nav-link[href="#${sectionId}"]`);

        if (scrollY > sectionTop && scrollY <= sectionTop + sectionHeight) {
            navLinks.forEach(link => link.classList.remove('active'));
            if (navLink) {
                navLink.classList.add('active');
            }
        }
    });
}

window.addEventListener('scroll', activateNavLink);

// Add CSS for active nav link
const style = document.createElement('style');
style.textContent = `
    .nav-link.active {
        color: var(--primary-color);
    }
    .nav-link.active::after {
        width: 100%;
    }
`;
document.head.appendChild(style);

// Performance optimization: Throttle scroll events
function throttle(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Apply throttling to scroll events
const throttledScroll = throttle(() => {
    activateNavLink();
}, 100);

window.addEventListener('scroll', throttledScroll);

// Handle icon loading - icons are now directly in HTML src attributes
function loadAppIcons() {
    const appIcons = document.querySelectorAll('.app-icon[data-app-id]');
    
    appIcons.forEach((img) => {
        // If image already has a src, handle loading
        if (img.src) {
            img.onload = () => {
                img.classList.add('loaded');
                // Hide placeholder when image loads successfully
                const placeholder = img.nextElementSibling;
                if (placeholder && placeholder.classList.contains('icon-placeholder')) {
                    placeholder.style.opacity = '0';
                    placeholder.style.pointerEvents = 'none';
                }
            };
            img.onerror = () => {
                console.warn(`Failed to load icon for app ${img.getAttribute('data-app-id')}`);
                // Keep placeholder visible if image fails to load
            };
        }
    });
}

// Load icons when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    // Load icons directly from pre-fetched URLs
    loadAppIcons();
    
    // Try API fallback after a delay if some icons didn't load
    setTimeout(() => {
        const unloadedIcons = document.querySelectorAll('.app-icon[data-app-id]:not(.loaded)');
        if (unloadedIcons.length > 0) {
            console.log('Some icons failed to load, trying API fallback...');
            loadAppIconsFromAPI();
        }
    }, 2000);
});

