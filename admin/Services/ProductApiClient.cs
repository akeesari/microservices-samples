using System.Net;
using System.Net.Http.Json;
using admin.Models;

namespace admin.Services;

// The Product API could not answer: PRODUCT_API_URL is not set, the service
// is not reachable, it was too slow, or it failed with a 5xx status.
public class ProductApiUnavailableException(string message, Exception? inner = null)
    : Exception(message, inner);

// Calls the Product API, the owner of the product catalog (Chapter-14).
// IHttpClientFactory creates the HttpClient with the base address and timeout
// from Program.cs, and reuses the connections behind it.
public class ProductApiClient(HttpClient http, ILogger<ProductApiClient> logger)
{
    // GET /products
    public async Task<IReadOnlyList<Product>> GetProductsAsync(CancellationToken cancellationToken)
    {
        using var response = await SendAsync(new HttpRequestMessage(HttpMethod.Get, "products"), cancellationToken);
        return await response.Content.ReadFromJsonAsync<List<Product>>(cancellationToken) ?? [];
    }

    // POST /products. Returns the new product, or the API's problem details
    // when it refuses the input (400 invalid, 409 duplicate SKU).
    public async Task<(Product? Created, HttpValidationProblemDetails? Problem)> CreateProductAsync(
        ProductInput input, CancellationToken cancellationToken)
    {
        var body = new { input.Sku, input.Name, Description = input.Description ?? string.Empty, input.Price };
        var request = new HttpRequestMessage(HttpMethod.Post, "products") { Content = JsonContent.Create(body) };
        using var response = await SendAsync(request, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            return (await response.Content.ReadFromJsonAsync<Product>(cancellationToken), null);
        }
        // 401: no valid access token; 403: the user lacks the "admin" role (Chapter-16)
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
        {
            return (null, new HttpValidationProblemDetails
            {
                Title = $"The Product API refused the change ({(int)response.StatusCode} {response.ReasonPhrase}). Sign in again as a staff member.",
            });
        }
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(cancellationToken);
        return (null, problem ?? new HttpValidationProblemDetails { Title = $"The Product API answered {(int)response.StatusCode}." });
    }

    // Sends a request and turns every way the call can fail into one exception,
    // so the pages show a banner instead of an error page.
    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (http.BaseAddress is null)
        {
            throw Unavailable(request, "PRODUCT_API_URL is not set");
        }

        HttpResponseMessage response;
        try
        {
            response = await http.SendAsync(request, cancellationToken);
        }
        catch (HttpRequestException ex)
        {
            throw Unavailable(request, ex.Message, ex);
        }
        catch (TaskCanceledException ex) when (!cancellationToken.IsCancellationRequested)
        {
            // HttpClient reports its own timeout as a cancelled task
            throw Unavailable(request, $"no answer within {http.Timeout.TotalSeconds:0} s", ex);
        }

        if ((int)response.StatusCode >= 500)
        {
            response.Dispose();
            throw Unavailable(request, $"status {(int)response.StatusCode}");
        }
        return response;
    }

    private ProductApiUnavailableException Unavailable(HttpRequestMessage request, string reason, Exception? inner = null)
    {
        logger.LogWarning("Product API unavailable: {Method} {Path} failed: {Reason}",
            request.Method, request.RequestUri, reason);
        return new ProductApiUnavailableException(reason, inner);
    }
}
