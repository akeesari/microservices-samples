using Microsoft.EntityFrameworkCore;
using productapi.Models;

namespace productapi.Data;

// EF Core's view of the Product API's own database (ProductDb on SQL Server).
// The numbered scripts in samples/microservices/sqlserver/scripts create the
// table; this class only maps it.
public class ProductDbContext(DbContextOptions<ProductDbContext> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var product = modelBuilder.Entity<Product>();
        product.ToTable("products");
        product.HasKey(p => p.Id);
        product.Property(p => p.Id).HasColumnName("id");
        product.Property(p => p.Sku).HasColumnName("sku").HasMaxLength(32);
        product.Property(p => p.Name).HasColumnName("name").HasMaxLength(100);
        product.Property(p => p.Description).HasColumnName("description").HasMaxLength(500);
        product.Property(p => p.Price).HasColumnName("price").HasPrecision(10, 2);
    }
}
