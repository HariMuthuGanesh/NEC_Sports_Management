import React, { useEffect, useState } from "react";
import { announcementsApi } from "../../services/api/apiServices";
import { Card } from "../../components/common/Card";
import SkeletonLoader from "../../components/common/SkeletonLoader";
import PublicInfoCard from "../../components/common/PublicInfoCard";
import Badge from "../../components/common/Badge";
import Button from "../../components/common/Button";
import { Modal } from "../../components/common/Modal";
import { Megaphone, Calendar, ArrowRight, ArrowLeft } from "lucide-react";
import "./PublicPortal.css";

function formatDate(val) {
  if (!val) return "Recent";
  try {
    const d = new Date(val);
    return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  } catch {
    return String(val);
  }
}

export default function PublicAnnouncements() {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  const fetchAnnouncements = () => {
    setLoading(true);
    setError(null);
    announcementsApi.getAnnouncements()
      .then(data => {
        setList(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setError(err.message || "Failed to load announcements.");
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchAnnouncements();
  }, []);

  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const paginatedList = list.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="nec-portal-page nec-public-announcements">
      {/* Page Header */}
      <div className="nec-page-header" style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "16px",
        paddingBottom: "16px"
      }}>
        <div>
          <h2 className="nec-page-title" style={{ margin: "0 0 4px" }}>
            Sports Bulletins & Official Announcements
          </h2>
          <p className="nec-page-desc" style={{ margin: 0 }}>
            Official notices, match rescheduling alerts, selection trials, and athletic circulars issued by the Directorate.
          </p>
        </div>

      </div>

      {/* Content */}
      {loading ? (
        <SkeletonLoader rows={4} />
      ) : error ? (
        <PublicInfoCard
          icon={Megaphone}
          title="Unable to Load Bulletins"
          message={error}
          actionText="Retry"
          onAction={fetchAnnouncements}
        />
      ) : list.length === 0 ? (
        <Card style={{ padding: "48px 24px", textAlign: "center" }}>
          <Megaphone size={48} style={{ color: "var(--nec-text-muted)", margin: "0 auto 16px" }} />
          <h3 style={{ margin: "0 0 8px", color: "var(--nec-text-main)" }}>No Bulletins Found</h3>
          <p style={{ margin: 0, color: "var(--nec-text-muted)" }}>
            No public announcements have been published yet.
          </p>
        </Card>
      ) : (
        <div className="nec-ann-full-list" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {paginatedList.map((ann, idx) => {
            const dateStr = formatDate(ann.created_at || ann.published_at || ann.postedDate);

            return (
              <Card
                key={ann.id || ann.announcement_id || idx}
                className="nec-ann-card"
                role="button"
                tabIndex={0}
                aria-label={ann.title}
                aria-haspopup="dialog"
                onClick={() => setSelectedAnnouncement(ann)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedAnnouncement(ann);
                  }
                }}
                style={{
                  borderRadius: "12px",
                  padding: "18px 20px",
                  border: "1px solid var(--nec-border)",
                  borderLeft: "4px solid var(--nec-blue-accent)",
                  cursor: "pointer"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <Badge variant="default" style={{ fontSize: "0.72rem", fontWeight: 700 }}>
                      {ann.category || "General Notice"}
                    </Badge>
                    {ann.target_department && (
                      <span style={{ fontSize: "0.75rem", color: "var(--nec-text-muted)", fontWeight: 600 }}>
                        Dept: {ann.target_department}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: "0.78rem", color: "var(--nec-text-muted)", display: "flex", alignItems: "center", gap: "4px" }}>
                    <Calendar size={13} /> {dateStr}
                  </span>
                </div>

                <h3 style={{ margin: "0 0 6px", fontSize: "1.15rem", fontWeight: 800, color: "var(--nec-text-main)" }}>
                  {ann.title}
                </h3>

                <p style={{
                  margin: 0,
                  fontSize: "0.88rem",
                  color: "var(--nec-text-muted)",
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere"
                }}>
                  {ann.content}
                </p>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="nec-pagination" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px" }}>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => p - 1)}
              >
                <ArrowLeft size={16} /> Previous
              </Button>
              <span className="nec-page-indicator" style={{ fontSize: "0.85rem", color: "var(--nec-text-muted)" }}>
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
              >
                Next <ArrowRight size={16} />
              </Button>
            </div>
          )}
        </div>
      )}

      {selectedAnnouncement && (
        <Modal isOpen title={selectedAnnouncement.title} onClose={() => setSelectedAnnouncement(null)}>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {selectedAnnouncement.content || "No description is available for this announcement."}
          </p>
        </Modal>
      )}
    </div>
  );
}
