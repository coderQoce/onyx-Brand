import { useEffect, useRef, useState } from 'react'
import { homepageContent } from '../config/homepage'
import { Icon } from './Icon'
import { useGetStorefrontSettingsQuery } from '../services/api'

export function SiteFooter() {
  const wordmarkRef = useRef<HTMLAnchorElement>(null)
  const [wordmarkVisible, setWordmarkVisible] = useState(false)
  const copy = homepageContent.footer
  const settings = useGetStorefrontSettingsQuery().data?.data.store
  const columns = [
    { title: copy.catalog, links: copy.links.catalog },
    { title: copy.about, links: copy.links.about },
    { title: copy.customers, links: copy.links.customers },
    { title: copy.contacts, links: copy.links.contacts },
  ]

  useEffect(() => {
    const wordmark = wordmarkRef.current
    if (!wordmark) return
    if (!('IntersectionObserver' in window)) {
      setWordmarkVisible(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setWordmarkVisible(true)
        observer.disconnect()
      }
    }, { threshold: 0.25 })
    observer.observe(wordmark)
    return () => observer.disconnect()
  }, [])

  return (
    <footer className="site-footer" id="footer">
      <div className="content-shell">
        <a
          aria-label={homepageContent.navigation.homeLink}
          className={`footer-wordmark${wordmarkVisible ? ' is-visible' : ''}`}
          href="/"
          ref={wordmarkRef}
        >
          <img alt="" src="/images/footer-branding.png" />
        </a>
        <div className="footer-grid">
          {columns.map((column, index) => (
            <nav aria-label={column.title} className="footer-column" key={column.title}>
              <h2>{column.title}</h2>
              {column.links.map((label) => (
                <a href={index === 0 ? '/shop' : index === 1 ? '/our-story' : index === 2 ? '/#benefits' : '/#footer'} key={label}>
                  {label}
                </a>
              ))}
            </nav>
          ))}
          <div className="footer-social">
            <h2>{copy.socialLabel}</h2>
            {settings?.socialLinks.instagram && <a aria-label="ONYX on Instagram" href={settings.socialLinks.instagram} rel="noreferrer" target="_blank"><Icon name="instagram" className="h-5 w-5" /></a>}
            {settings?.socialLinks.facebook && <a aria-label="ONYX on Facebook" href={settings.socialLinks.facebook} rel="noreferrer" target="_blank">FACEBOOK</a>}
            {settings?.socialLinks.tiktok && <a aria-label="ONYX on TikTok" href={settings.socialLinks.tiktok} rel="noreferrer" target="_blank">TIKTOK</a>}
          </div>
        </div>
        <div className="footer-bottom">
          <p>{settings?.footerText || copy.copyright}</p>
          <div aria-label={copy.paymentLabel} className="payment-types">
            <span>VISA</span>
            <span>MC</span>
            <span>AMEX</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
